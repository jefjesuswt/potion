use super::pending::PendingCalls;
use super::ws::HubClient;
use super::{Backoff, BoxFuture, ConnectionState, HubConnection, HubError, HubSocket};
use crate::launch::HubEndpoint;
use crate::protocol::HubMessage;
use crate::protocol::models::SessionSummary;
use crate::protocol::requests::{SessionIdPayload, SessionsListPayload};
use crate::stores::InMemorySeqStore;
use async_channel::{Receiver, Sender, unbounded};
use serde_json::Value;
use std::sync::{Arc, Mutex};
use std::time::Duration;

type Responder = Arc<dyn Fn(&str, &str, &Value) -> Option<String> + Send + Sync>;

struct FakeConnection {
    sent: Mutex<Vec<Value>>,
    incoming_tx: Sender<Option<Result<String, String>>>,
    incoming_rx: Receiver<Option<Result<String, String>>>,
    responder: Responder,
}

impl FakeConnection {
    fn new(responder: Responder) -> Self {
        let (incoming_tx, incoming_rx) = unbounded();
        Self {
            sent: Mutex::new(Vec::new()),
            incoming_tx,
            incoming_rx,
            responder,
        }
    }

    fn push(&self, text: &str) {
        let _ = self.incoming_tx.try_send(Some(Ok(text.to_string())));
    }

    fn drop_conn(&self) {
        let _ = self.incoming_tx.try_send(None);
    }

    fn sent_messages(&self) -> Vec<Value> {
        self.sent.lock().unwrap().clone()
    }
}

impl HubConnection for Arc<FakeConnection> {
    fn send_text(&self, text: String) -> BoxFuture<'_, Result<(), String>> {
        Box::pin(async move {
            let v: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
            let msg_type = v["type"].as_str().unwrap_or_default().to_string();
            let id = v["id"].as_str().unwrap_or_default().to_string();
            let payload = v["payload"].clone();
            self.sent.lock().unwrap().push(v);
            if let Some(reply) = (self.responder)(&msg_type, &id, &payload) {
                let _ = self.incoming_tx.try_send(Some(Ok(reply)));
            }
            Ok(())
        })
    }

    fn recv_text(&self) -> BoxFuture<'_, Option<Result<String, String>>> {
        Box::pin(async move { self.incoming_rx.recv().await.ok().flatten() })
    }

    fn close(&self) -> BoxFuture<'_, ()> {
        Box::pin(async move {
            let _ = self.incoming_tx.try_send(None);
        })
    }
}

struct FakeHubSocket {
    responder: Responder,
    connections: Mutex<Vec<Arc<FakeConnection>>>,
}

impl FakeHubSocket {
    fn new(responder: Responder) -> Arc<Self> {
        Arc::new(Self {
            responder,
            connections: Mutex::new(Vec::new()),
        })
    }

    fn conns(&self) -> Vec<Arc<FakeConnection>> {
        self.connections.lock().unwrap().clone()
    }
}

impl HubSocket for FakeHubSocket {
    fn connect(&self, _url: &str) -> BoxFuture<'_, Result<Box<dyn HubConnection>, String>> {
        Box::pin(async move {
            let c = Arc::new(FakeConnection::new(Arc::clone(&self.responder)));
            self.connections.lock().unwrap().push(Arc::clone(&c));
            let boxed: Box<dyn HubConnection> = Box::new(c);
            Ok(boxed)
        })
    }
}

fn ack(id: &str, result: &str) -> String {
    format!(r#"{{"type":"ack","ts":1,"payload":{{"replyTo":"{id}","result":{result}}}}}"#)
}

fn err_reply(id: &str, code: &str) -> String {
    format!(
        r#"{{"type":"error","ts":1,"payload":{{"replyTo":"{id}","code":"{code}","message":"err"}}}}"#
    )
}

async fn wait_for_state<F: Fn(&ConnectionState) -> bool>(
    client: &HubClient,
    pred: F,
) -> ConnectionState {
    if pred(&client.state()) {
        return client.state();
    }
    loop {
        let s = client.state_rx.recv().await.unwrap();
        if pred(&s) {
            return s;
        }
    }
}

async fn wait_for_sent(conn: &FakeConnection, count: usize) -> Vec<Value> {
    let deadline = std::time::Instant::now() + Duration::from_secs(2);
    loop {
        let sent = conn.sent_messages();
        if sent.len() >= count {
            return sent;
        }
        assert!(
            std::time::Instant::now() < deadline,
            "timed out waiting for {count} messages: {sent:?}"
        );
        smol::Timer::after(Duration::from_millis(1)).await;
    }
}

#[test]
fn backoff_doubles_and_caps() {
    let b = Backoff::default();
    assert_eq!(b.delay_for(1), 1_000);
    assert_eq!(b.delay_for(2), 2_000);
    assert_eq!(b.delay_for(3), 4_000);
    assert_eq!(b.delay_for(10), 30_000);
}

#[test]
fn pending_calls_correlates_and_fails_all() {
    let pending = PendingCalls::new();
    let (id, rx) = pending.open();
    assert!(pending.complete(&HubMessage::Ack {
        reply_to: id,
        result: serde_json::json!({"ok": true}),
    }));
    assert_eq!(rx.try_recv().unwrap().unwrap()["ok"], true);

    let (_id2, rx2) = pending.open();
    pending.fail_all("dropped");
    assert!(matches!(
        rx2.try_recv().unwrap(),
        Err(HubError::Unavailable(_))
    ));
}

#[test]
fn sends_hello_with_token_and_last_seq_and_handles_calls() {
    smol::block_on(async {
        let socket = FakeHubSocket::new(Arc::new(|t, id, _| match t {
            "hello" => Some(ack(id, "null")),
            "sessions.list" => Some(ack(
                id,
                r#"[{"id":"s1","personaId":"ada","projectDir":"/p","title":"t","state":"idle","parentSessionId":null,"createdAt":1,"updatedAt":2}]"#,
            )),
            _ => Some(err_reply(id, "not_found")),
        }));
        let ep = HubEndpoint {
            url: "ws://hub/ws".to_string(),
            token: "secreto".to_string(),
        };
        let seq = Arc::new(InMemorySeqStore::new(Some(41)));
        let client = HubClient::new(
            socket.clone(),
            Some(ep),
            seq,
            Backoff {
                base_ms: 20,
                max_ms: 50,
            },
            Duration::from_secs(5),
        );
        let c = Arc::clone(&client);
        let _task = smol::spawn(async move { c.run().await });

        let st = wait_for_state(&client, |s| matches!(s, ConnectionState::Connected { .. })).await;
        assert!(matches!(st, ConnectionState::Connected { .. }));

        let sent = socket.conns()[0].sent_messages();
        assert_eq!(sent[0]["type"], "hello");
        assert_eq!(sent[0]["payload"]["token"], "secreto");
        assert_eq!(sent[0]["payload"]["lastSeq"], 41);

        let list: Vec<SessionSummary> = client
            .call("sessions.list", &SessionsListPayload::default())
            .await
            .unwrap();
        assert_eq!(list[0].id, "s1");

        let err = client
            .call::<_, Value>(
                "session.stop",
                &SessionIdPayload {
                    session_id: "x".into(),
                },
            )
            .await
            .unwrap_err();
        assert!(matches!(err, HubError::Hub { ref code, .. } if code == "not_found"));
    });
}

#[test]
fn unauthorized_does_not_retry_and_unpaired_stays_idle() {
    smol::block_on(async {
        let socket = FakeHubSocket::new(Arc::new(|_, id, _| Some(err_reply(id, "unauthorized"))));
        let client = HubClient::new(
            socket.clone(),
            Some(HubEndpoint {
                url: "ws://hub/ws".to_string(),
                token: "bad".to_string(),
            }),
            Arc::new(InMemorySeqStore::new(None)),
            Backoff {
                base_ms: 10,
                max_ms: 20,
            },
            Duration::from_secs(5),
        );
        let c = Arc::clone(&client);
        let _task = smol::spawn(async move { c.run().await });

        wait_for_state(&client, |s| matches!(s, ConnectionState::Unauthorized)).await;
        smol::Timer::after(Duration::from_millis(50)).await;
        assert_eq!(socket.conns().len(), 1);

        let unpaired = HubClient::new(
            socket.clone(),
            None,
            Arc::new(InMemorySeqStore::new(None)),
            Backoff::default(),
            Duration::from_secs(5),
        );
        assert_eq!(unpaired.state(), ConnectionState::NotPaired);
        let res = unpaired
            .call::<_, Value>("personas.list", &serde_json::json!({}))
            .await;
        assert!(matches!(res, Err(HubError::Unavailable(_))));
    });
}

#[test]
fn drop_fails_inflight_and_reconnects_with_updated_last_seq_and_retry_now() {
    smol::block_on(async {
        let silent = Arc::new(Mutex::new(false));
        let silent_r = Arc::clone(&silent);
        let socket = FakeHubSocket::new(Arc::new(move |t, id, _| {
            if t == "hello" || !*silent_r.lock().unwrap() {
                Some(ack(id, "null"))
            } else {
                None
            }
        }));
        let client = HubClient::new(
            socket.clone(),
            Some(HubEndpoint {
                url: "ws://hub/ws".to_string(),
                token: "tok".to_string(),
            }),
            Arc::new(InMemorySeqStore::new(None)),
            Backoff {
                base_ms: 5_000,
                max_ms: 5_000,
            },
            Duration::from_secs(5),
        );
        let c = Arc::clone(&client);
        let _task = smol::spawn(async move { c.run().await });
        wait_for_state(&client, |s| matches!(s, ConnectionState::Connected { .. })).await;

        let conn1 = socket.conns()[0].clone();
        conn1.push(r#"{"type":"session.event","ts":1,"payload":{"seq":77,"sessionId":"s1","ts":1,"event":{"kind":"runtime_error","message":"x"}}}"#);
        let ev = client.messages_rx.recv().await.unwrap();
        assert!(matches!(ev, HubMessage::Event(_)));

        *silent.lock().unwrap() = true;
        let c2 = Arc::clone(&client);
        let inflight = smol::spawn(async move {
            c2.call::<_, Value>(
                "session.stop",
                &SessionIdPayload {
                    session_id: "s1".into(),
                },
            )
            .await
        });
        smol::Timer::after(Duration::from_millis(10)).await;
        conn1.drop_conn();
        assert!(matches!(inflight.await, Err(HubError::Unavailable(_))));
        wait_for_state(&client, |s| {
            matches!(s, ConnectionState::Disconnected { .. })
        })
        .await;

        client.retry_now();
        wait_for_state(&client, |s| matches!(s, ConnectionState::Connected { .. })).await;
        assert_eq!(socket.conns().len(), 2);
        assert_eq!(
            socket.conns()[1].sent_messages()[0]["payload"]["lastSeq"],
            77
        );
    });
}

#[test]
fn foreground_changes_send_presence_on_live_connection() {
    smol::block_on(async {
        let socket = FakeHubSocket::new(Arc::new(|_, id, _| Some(ack(id, "null"))));
        let client = HubClient::new(
            socket.clone(),
            Some(HubEndpoint {
                url: "ws://hub/ws".to_string(),
                token: "tok".to_string(),
            }),
            Arc::new(InMemorySeqStore::new(None)),
            Backoff {
                base_ms: 10,
                max_ms: 20,
            },
            Duration::from_secs(5),
        );
        let c = Arc::clone(&client);
        let _task = smol::spawn(async move { c.run().await });
        wait_for_state(&client, |s| matches!(s, ConnectionState::Connected { .. })).await;

        let conn = socket.conns()[0].clone();
        // El handshake también manda `presence(false)` si el flag ya está en false al llegar aquí:
        // no se cuenta con el número de mensajes, sino con el último presence enviado.
        let presences = |conn: &FakeConnection| -> Vec<bool> {
            conn.sent_messages()
                .iter()
                .filter(|m| m["type"] == "client.presence")
                .map(|m| m["payload"]["foreground"].as_bool().unwrap())
                .collect()
        };
        client.set_foreground(false);
        wait_until(|| presences(&conn).last() == Some(&false)).await;

        client.set_foreground(true);
        wait_until(|| presences(&conn).last() == Some(&true)).await;
        assert!(presences(&conn).contains(&false), "{:?}", presences(&conn));
    });
}

async fn wait_until(mut done: impl FnMut() -> bool) {
    let deadline = std::time::Instant::now() + Duration::from_secs(2);
    while !done() {
        assert!(std::time::Instant::now() < deadline, "timed out");
        smol::Timer::after(Duration::from_millis(1)).await;
    }
}

#[test]
fn reconnect_sends_presence_with_persisted_background_foreground() {
    smol::block_on(async {
        let socket = FakeHubSocket::new(Arc::new(|_, id, _| Some(ack(id, "null"))));
        let client = HubClient::new(
            socket.clone(),
            Some(HubEndpoint {
                url: "ws://hub/ws".to_string(),
                token: "tok".to_string(),
            }),
            Arc::new(InMemorySeqStore::new(None)),
            Backoff {
                base_ms: 5_000,
                max_ms: 5_000,
            },
            Duration::from_secs(5),
        );
        let c = Arc::clone(&client);
        let _task = smol::spawn(async move { c.run().await });
        wait_for_state(&client, |s| matches!(s, ConnectionState::Connected { .. })).await;

        let conn1 = socket.conns()[0].clone();
        client.set_foreground(false);
        let sent = wait_for_sent(&conn1, 2).await;
        assert_eq!(sent[1]["type"], "client.presence");
        assert_eq!(sent[1]["payload"]["foreground"], false);

        conn1.drop_conn();
        wait_for_state(&client, |s| {
            matches!(s, ConnectionState::Disconnected { .. })
        })
        .await;
        client.retry_now();
        wait_for_state(&client, |s| matches!(s, ConnectionState::Connected { .. })).await;

        let conn2 = socket.conns()[1].clone();
        let sent = wait_for_sent(&conn2, 2).await;
        assert_eq!(sent[0]["type"], "hello");
        assert_eq!(sent[1]["type"], "client.presence");
        assert_eq!(sent[1]["payload"]["foreground"], false);
    });
}

/// Windows localizes OS errors ("No se puede establecer una conexión…"): the reason keeps only the English `ErrorKind`.
#[test]
fn connect_error_is_english_whatever_the_os_language() {
    use async_tungstenite::tungstenite::Error;
    use std::io;
    let localized = io::Error::new(io::ErrorKind::ConnectionRefused, "No se puede establecer una conexión ya que el equipo de destino denegó expresamente dicha conexión. (os error 10061)");
    assert_eq!(crate::client::transport::connect_error(Error::Io(localized)), "connection refused");
    assert_eq!(crate::client::transport::connect_error(Error::Io(io::ErrorKind::TimedOut.into())), "timed out");
}
