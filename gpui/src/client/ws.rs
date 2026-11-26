use crate::i18n::tr;
mod connect;

use super::pending::PendingCalls;
use super::{Backoff, ConnectionState, HubConnection, HubError, HubSocket};
use crate::launch::HubEndpoint;
use crate::protocol::requests::PresencePayload;
use crate::protocol::{HubMessage, encode_client_request};
use crate::stores::SeqStore;
use async_channel::{Receiver, Sender, bounded};
use futures_lite::future;
use serde::Serialize;
use serde::de::DeserializeOwned;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

/// Authenticated WebSocket client with `hello` replay, exponential backoff and request correlation.
pub struct HubClient {
    socket: Arc<dyn HubSocket>,
    seq_store: Arc<dyn SeqStore>,
    backoff: Backoff,
    call_timeout: Duration,
    endpoint: Mutex<Option<HubEndpoint>>,
    endpoint_tx: Sender<Option<HubEndpoint>>,
    endpoint_rx: Receiver<Option<HubEndpoint>>,
    connection: Mutex<ConnectionState>,
    state_tx: Sender<ConnectionState>,
    pub state_rx: Receiver<ConnectionState>,
    messages_tx: Sender<HubMessage>,
    pub messages_rx: Receiver<HubMessage>,
    pending: PendingCalls,
    retry_tx: Sender<()>,
    retry_rx: Receiver<()>,
    live: Mutex<Option<Arc<dyn HubConnection>>>,
    foreground: Mutex<bool>,
}

impl HubClient {
    pub fn new(
        socket: Arc<dyn HubSocket>,
        initial_endpoint: Option<HubEndpoint>,
        seq_store: Arc<dyn SeqStore>,
        backoff: Backoff,
        call_timeout: Duration,
    ) -> Arc<Self> {
        let (endpoint_tx, endpoint_rx) = bounded(8);
        let (state_tx, state_rx) = bounded(64);
        let (messages_tx, messages_rx) = bounded(1024);
        let (retry_tx, retry_rx) = bounded(1);
        let initial_state = if initial_endpoint.is_some() {
            ConnectionState::Connecting { attempt: 1 }
        } else {
            ConnectionState::NotPaired
        };
        let _ = state_tx.try_send(initial_state.clone());
        Arc::new(Self {
            socket,
            seq_store,
            backoff,
            call_timeout,
            endpoint: Mutex::new(initial_endpoint),
            endpoint_tx,
            endpoint_rx,
            connection: Mutex::new(initial_state),
            state_tx,
            state_rx,
            messages_tx,
            messages_rx,
            pending: PendingCalls::new(),
            retry_tx,
            retry_rx,
            live: Mutex::new(None),
            foreground: Mutex::new(true),
        })
    }

    pub fn state(&self) -> ConnectionState {
        lock(&self.connection).clone()
    }

    pub fn current_endpoint(&self) -> Option<HubEndpoint> {
        lock(&self.endpoint).clone()
    }

    pub fn set_endpoint(&self, ep: Option<HubEndpoint>) {
        *lock(&self.endpoint) = ep.clone();
        let _ = self.endpoint_tx.try_send(ep);
    }

    pub fn retry_now(&self) {
        let _ = self.retry_tx.try_send(());
    }

    pub fn set_foreground(self: &Arc<Self>, value: bool) {
        *lock(&self.foreground) = value;
        if let Some(conn) = lock(&self.live).clone() {
            let this = Arc::clone(self);
            smol::spawn(async move {
                let _: Result<serde_json::Value, _> = this
                    .send_raw(
                        &*conn,
                        "client.presence",
                        &PresencePayload { foreground: value },
                    )
                    .await;
            })
            .detach();
        }
    }

    pub async fn call<P: Serialize, R: DeserializeOwned>(
        &self,
        msg_type: &str,
        payload: &P,
    ) -> Result<R, HubError> {
        let conn = lock(&self.live)
            .clone()
            .ok_or_else(|| HubError::Unavailable(tr("No connection to the hub.").to_string()))?;
        self.send_raw(&*conn, msg_type, payload).await
    }

    pub async fn run(&self) {
        let mut current = self.current_endpoint();
        loop {
            while let Ok(next) = self.endpoint_rx.try_recv() {
                current = next;
            }
            match current.clone() {
                None => {
                    self.set_state(ConnectionState::NotPaired);
                    let Ok(next) = self.endpoint_rx.recv().await else {
                        return;
                    };
                    current = next;
                }
                Some(ep) => {
                    let next = future::or(
                        async {
                            self.keep_connected(&ep).await;
                            None
                        },
                        async { Some(self.endpoint_rx.recv().await.ok()) },
                    )
                    .await;
                    match next {
                        Some(Some(new_ep)) => current = new_ep,
                        Some(None) => return,
                        None => {}
                    }
                }
            }
        }
    }

    fn set_state(&self, next: ConnectionState) {
        let mut guard = lock(&self.connection);
        if *guard != next {
            *guard = next.clone();
            let _ = self.state_tx.try_send(next);
        }
    }

    async fn send_raw<P: Serialize, R: DeserializeOwned>(
        &self,
        conn: &dyn HubConnection,
        msg_type: &str,
        payload: &P,
    ) -> Result<R, HubError> {
        let (id, rx) = self.pending.open();
        let encoded = match encode_client_request(msg_type, &id, payload) {
            Ok(s) => s,
            Err(e) => {
                self.pending.forget(&id);
                return Err(HubError::Codec(e.to_string()));
            }
        };
        if let Err(e) = conn.send_text(encoded).await {
            self.pending.forget(&id);
            return Err(HubError::Unavailable(e));
        }
        let res = future::or(
            async {
                rx.recv()
                    .await
                    .unwrap_or_else(|_| Err(HubError::Unavailable(tr("Connection closed.").into())))
            },
            async {
                smol::Timer::after(self.call_timeout).await;
                Err(HubError::Timeout)
            },
        )
        .await;
        self.pending.forget(&id);
        serde_json::from_value(res?).map_err(|e| HubError::Codec(e.to_string()))
    }
}
