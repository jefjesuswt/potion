use super::shell::ShellView;
use crate::client::ws::HubClient;
use crate::client::{Backoff, BoxFuture, ConnectionState, HubConnection, HubSocket};
use crate::launch::HubEndpoint;
use crate::stores::InMemorySeqStore;
use async_channel::{Receiver, Sender, unbounded};
use gpui_kit::test::{TestAppContextExt, TestWindowExt};
use gpui_kit::{AnyWindowHandle, AppContext, TestAppContext, WindowOptions};
use serde_json::Value;
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Duration;

#[derive(Clone, Copy, PartialEq, Eq)]
enum FakeMode {
    Pending,
    Connected,
    DropOnce,
    Unauthorized,
}

struct FakeConnection {
    incoming_tx: Sender<Option<Result<String, String>>>,
    incoming_rx: Receiver<Option<Result<String, String>>>,
    unauthorized: bool,
    drop_after_hello: bool,
}

impl FakeConnection {
    fn new(unauthorized: bool, drop_after_hello: bool) -> Self {
        let (incoming_tx, incoming_rx) = unbounded();
        Self {
            incoming_tx,
            incoming_rx,
            unauthorized,
            drop_after_hello,
        }
    }
}

impl HubConnection for Arc<FakeConnection> {
    fn send_text(&self, text: String) -> BoxFuture<'_, Result<(), String>> {
        Box::pin(async move {
            let request: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
            let msg_type = request["type"].as_str().unwrap_or_default();
            let id = request["id"].as_str().unwrap_or_default();

            if msg_type == "hello" {
                if self.unauthorized {
                    let reply = format!(
                        r#"{{"type":"error","ts":1,"payload":{{"replyTo":"{id}","code":"unauthorized","message":"bad token"}}}}"#
                    );
                    let _ = self.incoming_tx.try_send(Some(Ok(reply)));
                } else {
                    let welcome = r#"{"type":"welcome","ts":1,"payload":{"hubVersion":"0.11.0","lastSeq":0}}"#;
                    let reply = format!(
                        r#"{{"type":"ack","ts":1,"payload":{{"replyTo":"{id}","result":null}}}}"#
                    );
                    let _ = self.incoming_tx.try_send(Some(Ok(welcome.to_string())));
                    let _ = self.incoming_tx.try_send(Some(Ok(reply)));
                    if self.drop_after_hello {
                        let _ = self.incoming_tx.try_send(None);
                    }
                }
            } else {
                let reply = format!(
                    r#"{{"type":"ack","ts":1,"payload":{{"replyTo":"{id}","result":null}}}}"#
                );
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
    mode: FakeMode,
    attempts: AtomicUsize,
}

impl FakeHubSocket {
    fn new(mode: FakeMode) -> Arc<Self> {
        Arc::new(Self {
            mode,
            attempts: AtomicUsize::new(0),
        })
    }
}

impl HubSocket for FakeHubSocket {
    fn connect(&self, _url: &str) -> BoxFuture<'_, Result<Box<dyn HubConnection>, String>> {
        Box::pin(async move {
            if self.mode == FakeMode::Pending {
                return std::future::pending::<Result<Box<dyn HubConnection>, String>>().await;
            }
            let attempt = self.attempts.fetch_add(1, Ordering::SeqCst);
            let conn = Arc::new(FakeConnection::new(
                self.mode == FakeMode::Unauthorized,
                self.mode == FakeMode::DropOnce && attempt == 0,
            ));
            let boxed: Box<dyn HubConnection> = Box::new(conn);
            Ok(boxed)
        })
    }
}

fn endpoint() -> HubEndpoint {
    HubEndpoint {
        url: "ws://hub/ws".to_string(),
        token: "tok".to_string(),
    }
}

fn client(socket: Arc<FakeHubSocket>, paired: bool) -> Arc<HubClient> {
    HubClient::new(
        socket,
        paired.then(endpoint),
        Arc::new(InMemorySeqStore::new(None)),
        Backoff {
            base_ms: 5_000,
            max_ms: 5_000,
        },
        Duration::from_secs(5),
    )
}

fn start(cx: &TestAppContext, client: Arc<HubClient>) -> gpui_kit::Task<()> {
    cx.background_spawn(async move { client.run().await })
}

async fn wait_for_state(
    cx: &mut TestAppContext,
    window: AnyWindowHandle,
    client: &Arc<HubClient>,
    pred: impl Fn(&ConnectionState) -> bool,
) {
    let observed = Arc::clone(client);
    cx.wait_for(window, Duration::from_secs(2), move |_, _| {
        pred(&observed.state())
    })
    .await;
}

fn open_shell(cx: &mut TestAppContext, client: Arc<HubClient>) -> AnyWindowHandle {
    cx.update(gpui_kit::init);
    cx.update(|cx| {
        gpui_kit::open_window(WindowOptions::default(), cx, move |window, cx| {
            cx.new(|cx| ShellView::new(client, window, cx))
        })
        .expect("open shell test window")
        .0
    })
}

fn assert_status(
    cx: &mut TestAppContext,
    window: AnyWindowHandle,
    expected: &str,
    retry_visible: bool,
) {
    cx.update_window(window, |_, window, cx| {
        window.render_frame(cx);
        let status = window.find("connection_status");
        assert!(status.visible());
        assert_eq!(status.value(), Some(expected));
        let texts = gpui_kit::base::test_support::texts(window);
        assert!(
            texts
                .iter()
                .any(|text| text.visible() && text.text() == expected),
            "status text was not painted: {texts:?}"
        );
        if retry_visible {
            assert_eq!(window.find("retry_now").label(), Some("Retry now"));
        } else {
            assert!(window.try_find("retry_now").is_none());
        }
    })
    .unwrap();
}

/// Connected: like Compose, nothing about the connection is shown.
fn assert_connected_quietly(cx: &mut TestAppContext, window: AnyWindowHandle) {
    cx.update_window(window, |_, window, cx| {
        window.render_frame(cx);
        assert!(window.try_find("connection_status").is_none());
        assert!(window.try_find("retry_now").is_none());
    })
    .unwrap();
}

#[gpui_kit::test]
fn shell_shows_not_paired(cx: &mut TestAppContext) {
    let client = client(FakeHubSocket::new(FakeMode::Connected), false);
    let window = open_shell(cx, client);
    assert_status(cx, window, "No hub paired", false);
}

#[gpui_kit::test]
fn shell_shows_connecting(cx: &mut TestAppContext) {
    let client = client(FakeHubSocket::new(FakeMode::Pending), true);
    let _task = start(cx, client.clone());
    let window = open_shell(cx, client);
    assert_status(cx, window, "Connecting to the hub (attempt 1)…", false);
}

#[gpui_kit::test]
async fn shell_shows_connected_after_welcome(cx: &mut TestAppContext) {
    let client = client(FakeHubSocket::new(FakeMode::Connected), true);
    let _task = start(cx, client.clone());
    let window = open_shell(cx, client.clone());
    wait_for_state(
        cx,
        window,
        &client,
        |state| matches!(state, ConnectionState::Connected { hub_version } if hub_version == "0.11.0"),
    )
    .await;
    cx.run_until_parked();
    assert_connected_quietly(cx, window);
}

#[gpui_kit::test]
async fn shell_shows_disconnected_and_retry_now_reconnects(cx: &mut TestAppContext) {
    let client = client(FakeHubSocket::new(FakeMode::DropOnce), true);
    let _task = start(cx, client.clone());
    let window = open_shell(cx, client.clone());
    wait_for_state(cx, window, &client, |state| {
        matches!(state, ConnectionState::Disconnected { .. })
    })
    .await;
    cx.run_until_parked();
    assert_status(
        cx,
        window,
        "Can't reach the hub: The hub closed the connection. (retrying in 5 s)",
        true,
    );

    cx.update_window(window, |_, window, cx| {
        window.render_frame(cx);
        assert_eq!(window.find("retry_now").label(), Some("Retry now"));
        window.click("retry_now", cx);
    })
    .unwrap();

    wait_for_state(
        cx,
        window,
        &client,
        |state| matches!(state, ConnectionState::Connected { hub_version } if hub_version == "0.11.0"),
    )
    .await;
    cx.run_until_parked();
    assert_connected_quietly(cx, window);
}

#[gpui_kit::test]
async fn shell_shows_unauthorized(cx: &mut TestAppContext) {
    let client = client(FakeHubSocket::new(FakeMode::Unauthorized), true);
    let _task = start(cx, client.clone());
    let window = open_shell(cx, client.clone());
    wait_for_state(cx, window, &client, |state| {
        matches!(state, ConnectionState::Unauthorized)
    })
    .await;
    cx.run_until_parked();
    assert_status(
        cx,
        window,
        "Token rejected (unauthorized). Check the pairing.",
        false,
    );
}
