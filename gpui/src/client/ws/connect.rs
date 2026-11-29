//! Connection lifecycle: backoff loop, handshake and read loop for [`HubClient`].

use crate::i18n::tr;
use super::super::{ConnectionState, HubConnection, HubError};
use super::{HubClient, lock};
use crate::launch::HubEndpoint;
use crate::protocol::requests::{HelloPayload, PresencePayload};
use crate::protocol::{HubMessage, decode_hub_message};
use futures_lite::future;
use std::sync::{Arc, Mutex};
use std::time::Duration;

impl HubClient {
    pub(super) async fn keep_connected(&self, ep: &HubEndpoint) {
        let mut attempt: u32 = 0;
        loop {
            attempt = attempt.saturating_add(1);
            self.set_state(ConnectionState::Connecting { attempt });
            let reason = match self.run_connection(ep, &mut attempt).await {
                Ok(msg) => msg,
                Err(HubError::Hub { code, .. }) if code == "unauthorized" => {
                    self.set_state(ConnectionState::Unauthorized);
                    let _ = self.endpoint_rx.recv().await;
                    return;
                }
                Err(err) => err.to_string(),
            };
            let wait_ms = self.backoff.delay_for(attempt.max(1));
            self.set_state(ConnectionState::Disconnected {
                reason,
                retry_in_ms: wait_ms,
            });
            let _ = future::or(
                async {
                    smol::Timer::after(Duration::from_millis(wait_ms)).await;
                },
                async {
                    let _ = self.retry_rx.recv().await;
                },
            )
            .await;
        }
    }

    async fn run_connection(
        &self,
        ep: &HubEndpoint,
        attempt: &mut u32,
    ) -> Result<String, HubError> {
        let conn: Arc<dyn HubConnection> = self
            .socket
            .connect(&ep.url)
            .await
            .map(Arc::from)
            .map_err(HubError::Unavailable)?;
        let welcome_info: Mutex<Option<(String, Option<String>)>> = Mutex::new(None);
        let result = future::or(
            async { Ok(self.read_loop(&*conn, &welcome_info).await) },
            async {
                self.handshake(&conn, ep, attempt, &welcome_info).await?;
                std::future::pending::<Result<String, HubError>>().await
            },
        )
        .await;
        *lock(&self.live) = None;
        self.pending.fail_all(tr("The connection to the hub dropped."));
        conn.close().await;
        result
    }

    async fn handshake(
        &self,
        conn: &Arc<dyn HubConnection>,
        ep: &HubEndpoint,
        attempt: &mut u32,
        welcome_info: &Mutex<Option<(String, Option<String>)>>,
    ) -> Result<(), HubError> {
        let payload = HelloPayload {
            token: ep.token.clone(),
            last_seq: self.seq_store.load(),
        };
        let _: serde_json::Value = self.send_raw(&**conn, "hello", &payload).await?;
        *lock(&self.live) = Some(Arc::clone(conn));
        *attempt = 0;
        let (hub_version, potion_version) = lock(welcome_info)
            .clone()
            .unwrap_or_else(|| ("?".to_string(), None));
        self.set_state(ConnectionState::Connected {
            hub_version,
            potion_version,
        });
        if !*lock(&self.foreground) {
            let _: Result<serde_json::Value, _> = self
                .send_raw(
                    &**conn,
                    "client.presence",
                    &PresencePayload { foreground: false },
                )
                .await;
        }
        Ok(())
    }

    async fn read_loop(&self, conn: &dyn HubConnection, welcome: &Mutex<Option<(String, Option<String>)>>) -> String {
        while let Some(frame) = conn.recv_text().await {
            let Ok(text) = frame else {
                return frame.err().unwrap_or_else(|| "error de red".to_string());
            };
            let Ok(msg) = decode_hub_message(&text) else {
                continue;
            };
            if let HubMessage::Welcome { hub_version, potion_version, .. } = &msg {
                *lock(welcome) = Some((hub_version.clone(), potion_version.clone()));
            }
            if let HubMessage::Event(env) = &msg {
                if let Some(seq) = env.seq.filter(|&s| s > self.seq_store.load().unwrap_or(0)) {
                    self.seq_store.save(seq);
                }
            }
            if !self.pending.complete(&msg) {
                let _ = self.messages_tx.try_send(msg);
            }
        }
        tr("The hub closed the connection.").to_string()
    }
}
