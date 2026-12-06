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
fn shell_first_connection_attempt_is_quiet(cx: &mut TestAppContext) {
    // The first attempt shows nothing (no status in the sidebar footer either); a failed one shows the banner.
    let client = client(FakeHubSocket::new(FakeMode::Pending), true);
    let _task = start(cx, client.clone());
    let window = open_shell(cx, client);
    assert_connected_quietly(cx, window);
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
        |state| matches!(state, ConnectionState::Connected { hub_version, .. } if hub_version == "0.11.0"),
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
        |state| matches!(state, ConnectionState::Connected { hub_version, .. } if hub_version == "0.11.0"),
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

#[gpui_kit::test]
fn shell_home_without_session_omits_persona_and_new_session_header(cx: &mut TestAppContext) {
    let c = client(FakeHubSocket::new(FakeMode::Connected), false);
    cx.update(gpui_kit::init);
    let (window, view) = cx.update(|cx| {
        gpui_kit::open_window(WindowOptions::default(), cx, move |window, cx| {
            cx.new(|cx| ShellView::new(c, window, cx))
        })
        .expect("open shell test window")
    });

    view.update(cx, |v, cx| {
        std::rc::Rc::make_mut(&mut v.state.personas).push(crate::protocol::persona::PersonaSummary {
            id: "kai".into(),
            name: "Kai".into(),
            role: "worker".into(),
            model: "sonnet".into(),
            color: None,
            shape: None,
            effort: None,
            permission_mode: Default::default(),
            runtime: "claude".into(),
            memory_chars: Some(120),
        });
        cx.notify();
    });

    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        assert_eq!(win.find("home_new_debate").label(), Some("New debate"));
        assert!(win.try_find("open_agent_btn").is_none());
        assert!(win.try_find("stop_session").is_none());
    })
    .unwrap();

    // Selecting a persona opens the chat header for that persona.
    view.update(cx, |v, cx| {
        v.state.nav.navigate(crate::state::app_state::AppRoute::Chat {
            session_id: None,
            persona_id: Some("kai".into()),
        });
        cx.notify();
    });
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("home_new_debate").is_none());
        assert!(win.try_find("open_agent_btn").is_some());
    })
    .unwrap();
}

#[gpui_kit::test]
fn shell_language_switch_updates_all_input_placeholders(cx: &mut TestAppContext) {
    use crate::i18n::Lang;
    use crate::protocol::questions::{Question, QuestionSet, QuestionSetStatus, QuestionSource};
    use crate::ui::settings::AppearanceHost;

    let c = client(FakeHubSocket::new(FakeMode::Connected), false);
    cx.update(gpui_kit::init);
    let (window, view) = cx.update(|cx| {
        gpui_kit::open_window(WindowOptions::default(), cx, move |window, cx| {
            cx.new(|cx| ShellView::new(c, window, cx))
        })
        .expect("open shell test window")
    });

    // Seed a pending question so QuestionInputs creates a note input too.
    view.update(cx, |v, cx| {
        std::rc::Rc::make_mut(&mut v.state.questions).upsert(QuestionSet {
            id: "qs-1".into(),
            session_id: "s-1".into(),
            persona_id: "kai".into(),
            source: QuestionSource::Ask,
            tool_use_id: Some("tu-1".into()),
            title: None,
            subtitle: None,
            status: QuestionSetStatus::Pending,
            questions: vec![Question {
                id: "q-1".into(),
                title: "What?".into(),
                group: None,
                header: Some("Name".into()),
                context: None,
                key: None,
                multiple: None,
                options: Vec::new(),
                decided: None,
            }],
            answers: None,
            created_at: 1,
            resolved_at: None,
        });
        cx.notify();
    });

    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        view.read_with(cx, |v, cx| {
            assert_eq!(v.sidebar.search.read(cx).presentation().placeholder().as_ref(), "Search");
            assert_eq!(v.settings.read(cx).knowledge_inputs.user_profile.read(cx).presentation().placeholder().as_ref(), "I am…, I prefer…, I usually…");
            assert_eq!(v.composer.input.read(cx).presentation().placeholder().as_ref(), "Message… (@ file, / command)");
            assert_eq!(v.debates.read(cx).draft.topic_input.read(cx).presentation().placeholder().as_ref(), "Debate topic…");
            assert_eq!(v.board.read(cx).inputs.title.read(cx).presentation().placeholder().as_ref(), "Card title…");
            assert_eq!(v.plan.read(cx).inputs.comment.read(cx).presentation().placeholder().as_ref(), "Comment on this block…");
            assert_eq!(v.browser_ui.url.read(cx).presentation().placeholder().as_ref(), "Address or search");
            assert_eq!(v.question_inputs.note("qs-1", "q-1").unwrap().read(cx).presentation().placeholder().as_ref(), "Your answer");
        });

        let settings = view.read(cx).settings.clone();
        settings.update(cx, |s, cx| s.on_set_language(Lang::Es, win, cx));
        view.read_with(cx, |v, cx| {
            assert_eq!(v.sidebar.search.read(cx).presentation().placeholder().as_ref(), "Buscar");
            assert_eq!(v.settings.read(cx).knowledge_inputs.user_profile.read(cx).presentation().placeholder().as_ref(), "Soy…, prefiero…, suelo…");
            assert_eq!(v.composer.input.read(cx).presentation().placeholder().as_ref(), "Escribe un mensaje… (@ archivo, / comando)");
            assert_eq!(v.debates.read(cx).draft.topic_input.read(cx).presentation().placeholder().as_ref(), "Tema del debate…");
            assert_eq!(v.board.read(cx).inputs.title.read(cx).presentation().placeholder().as_ref(), "Título de la tarjeta…");
            assert_eq!(v.plan.read(cx).inputs.comment.read(cx).presentation().placeholder().as_ref(), "Comenta este bloque…");
            assert_eq!(v.browser_ui.url.read(cx).presentation().placeholder().as_ref(), "Dirección o búsqueda");
            assert_eq!(v.question_inputs.note("qs-1", "q-1").unwrap().read(cx).presentation().placeholder().as_ref(), "Tu respuesta");
        });

        settings.update(cx, |s, cx| s.on_set_language(Lang::En, win, cx));
        view.read_with(cx, |v, cx| {
            assert_eq!(v.sidebar.search.read(cx).presentation().placeholder().as_ref(), "Search");
            assert_eq!(v.composer.input.read(cx).presentation().placeholder().as_ref(), "Message… (@ file, / command)");
        });
    })
    .unwrap();
}

#[gpui_kit::test]
async fn pairing_pin_refreshes_on_reconnect_and_on_expiry(cx: &mut TestAppContext) {
    use crate::state::app_state::SettingsSection;
    use crate::ui::sidebar::SidebarHost;

    struct PairingConn {
        tx: Sender<Option<Result<String, String>>>,
        rx: Receiver<Option<Result<String, String>>>,
        pin_counter: Arc<AtomicUsize>,
    }
    impl HubConnection for Arc<PairingConn> {
        fn send_text(&self, text: String) -> BoxFuture<'_, Result<(), String>> {
            Box::pin(async move {
                let req: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
                let kind = req["type"].as_str().unwrap_or_default();
                let id = req["id"].as_str().unwrap_or_default();
                if kind == "hello" {
                    let welcome = r#"{"type":"welcome","ts":1,"payload":{"hubVersion":"0.26.0","potionVersion":"0.1.0","lastSeq":0}}"#;
                    let ack = format!(r#"{{"type":"ack","ts":1,"payload":{{"replyTo":"{id}","result":null}}}}"#);
                    let _ = self.tx.try_send(Some(Ok(welcome.into())));
                    let _ = self.tx.try_send(Some(Ok(ack)));
                } else if kind == "pairing.info" {
                    let n = self.pin_counter.fetch_add(1, Ordering::SeqCst) + 1;
                    let now_ms = std::time::SystemTime::now()
                        .duration_since(std::time::UNIX_EPOCH)
                        .unwrap()
                        .as_millis() as i64;
                    // First PIN has long expiry (tested via reconnect); second PIN expires quickly (tested via expiry).
                    let ttl = if n == 2 { 60 } else { 300_000 };
                    let pin = format!("{n:06}");
                    let ack = format!(
                        r#"{{"type":"ack","ts":1,"payload":{{"replyTo":"{id}","result":{{"wsUrl":"ws://127.0.0.1:7418/ws","pin":"{pin}","expiresAt":{}}}}}}}"#,
                        now_ms + ttl
                    );
                    let _ = self.tx.try_send(Some(Ok(ack)));
                } else {
                    let ack = format!(r#"{{"type":"ack","ts":1,"payload":{{"replyTo":"{id}","result":null}}}}"#);
                    let _ = self.tx.try_send(Some(Ok(ack)));
                }
                Ok(())
            })
        }
        fn recv_text(&self) -> BoxFuture<'_, Option<Result<String, String>>> {
            Box::pin(async move { self.rx.recv().await.ok().flatten() })
        }
        fn close(&self) -> BoxFuture<'_, ()> {
            Box::pin(async move { let _ = self.tx.try_send(None); })
        }
    }

    struct SharedPairingSocket {
        pin_counter: Arc<AtomicUsize>,
        conns: std::sync::Mutex<Vec<Arc<PairingConn>>>,
    }
    impl HubSocket for SharedPairingSocket {
        fn connect(&self, _: &str) -> BoxFuture<'_, Result<Box<dyn HubConnection>, String>> {
            Box::pin(async move {
                let (tx, rx) = unbounded();
                let c = Arc::new(PairingConn {
                    tx,
                    rx,
                    pin_counter: Arc::clone(&self.pin_counter),
                });
                self.conns.lock().unwrap().push(Arc::clone(&c));
                let boxed: Box<dyn HubConnection> = Box::new(c);
                Ok(boxed)
            })
        }
    }

    let socket = Arc::new(SharedPairingSocket {
        pin_counter: Arc::new(AtomicUsize::new(0)),
        conns: Default::default(),
    });
    let client = HubClient::new(
        socket.clone(),
        Some(endpoint()),
        Arc::new(InMemorySeqStore::new(None)),
        Backoff { base_ms: 5_000, max_ms: 5_000 },
        Duration::from_secs(5),
    );
    let _task = start(cx, client.clone());
    cx.update(gpui_kit::init);
    let client_for_view = Arc::clone(&client);
    let (window, view) = cx.update(|cx| {
        gpui_kit::open_window(WindowOptions::default(), cx, move |window, cx| {
            cx.new(|cx| ShellView::new(client_for_view, window, cx))
        })
        .unwrap()
    });
    wait_for_state(cx, window, &client, |s| matches!(s, ConnectionState::Connected { .. })).await;

    // Open Settings → Hub: fetches PIN #1 ("000001").
    cx.update_window(window, |_, win, cx| {
        view.update(cx, |v, cx| SidebarHost::on_open_settings_at(v, SettingsSection::Hub, win, cx));
    })
    .unwrap();
    let v_obs = view.clone();
    cx.wait_for(window, Duration::from_secs(2), move |_, cx| {
        v_obs.read(cx).settings.read(cx).pairing.info.as_ref().map(|p| p.pin.as_str()) == Some("000001")
    })
    .await;

    // Simulate hub restart (drop connection): old PIN is cleared, reconnect automatically requests PIN #2 ("000002").
    let conn1 = socket.conns.lock().unwrap()[0].clone();
    let _ = conn1.tx.try_send(None);
    wait_for_state(cx, window, &client, |s| matches!(s, ConnectionState::Disconnected { .. })).await;
    client.retry_now();
    wait_for_state(cx, window, &client, |s| matches!(s, ConnectionState::Connected { .. })).await;
    let v_obs2 = view.clone();
    cx.wait_for(window, Duration::from_secs(2), move |_, cx| {
        v_obs2.read(cx).settings.read(cx).pairing.info.as_ref().map(|p| p.pin.as_str()) == Some("000002")
    })
    .await;

    // PIN #2 expires after 60ms -> advance background clock and verify PIN #3 ("000003") is requested.
    cx.background_executor.advance_clock(Duration::from_millis(100));
    let v_obs3 = view.clone();
    cx.wait_for(window, Duration::from_secs(2), move |_, cx| {
        v_obs3.read(cx).settings.read(cx).pairing.info.as_ref().map(|p| p.pin.as_str()) == Some("000003")
    })
    .await;
}

#[gpui_kit::test]
async fn personas_refresh_on_window_focus_and_reconnect(cx: &mut TestAppContext) {
    use crate::protocol::persona::PersonaSummary;
    use std::sync::Mutex;

    fn persona(id: &str, name: &str) -> PersonaSummary {
        PersonaSummary {
            id: id.into(),
            name: name.into(),
            role: "worker".into(),
            model: "sonnet".into(),
            color: None,
            shape: None,
            effort: None,
            permission_mode: Default::default(),
            runtime: "claude".into(),
            memory_chars: None,
        }
    }

    struct PersonasConn {
        tx: Sender<Option<Result<String, String>>>,
        rx: Receiver<Option<Result<String, String>>>,
        personas: Arc<Mutex<Vec<PersonaSummary>>>,
    }

    impl HubConnection for Arc<PersonasConn> {
        fn send_text(&self, text: String) -> BoxFuture<'_, Result<(), String>> {
            Box::pin(async move {
                let req: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
                let kind = req["type"].as_str().unwrap_or_default();
                let id = req["id"].as_str().unwrap_or_default();
                if kind == "hello" {
                    let _ = self.tx.try_send(Some(Ok(
                        r#"{"type":"welcome","ts":1,"payload":{"hubVersion":"0.11.0","lastSeq":0}}"#.into(),
                    )));
                    let _ = self.tx.try_send(Some(Ok(format!(
                        r#"{{"type":"ack","ts":1,"payload":{{"replyTo":"{id}","result":null}}}}"#
                    ))));
                } else if kind == "personas.list" {
                    let result = serde_json::to_string(&*self.personas.lock().unwrap()).unwrap();
                    let _ = self.tx.try_send(Some(Ok(format!(
                        r#"{{"type":"ack","ts":1,"payload":{{"replyTo":"{id}","result":{result}}}}}"#
                    ))));
                } else if kind == "client.presence" {
                    // `set_foreground` sends presence on smol's global pool; don't wake the test scheduler from there.
                    return Ok(());
                } else {
                    let _ = self.tx.try_send(Some(Ok(format!(
                        r#"{{"type":"ack","ts":1,"payload":{{"replyTo":"{id}","result":[]}}}}"#
                    ))));
                }
                Ok(())
            })
        }
        fn recv_text(&self) -> BoxFuture<'_, Option<Result<String, String>>> {
            Box::pin(async move { self.rx.recv().await.ok().flatten() })
        }
        fn close(&self) -> BoxFuture<'_, ()> {
            Box::pin(async move { let _ = self.tx.try_send(None); })
        }
    }

    struct PersonasSocket {
        personas: Arc<Mutex<Vec<PersonaSummary>>>,
        conns: Mutex<Vec<Arc<PersonasConn>>>,
    }

    impl HubSocket for PersonasSocket {
        fn connect(&self, _: &str) -> BoxFuture<'_, Result<Box<dyn HubConnection>, String>> {
            Box::pin(async move {
                let (tx, rx) = unbounded();
                let c = Arc::new(PersonasConn { tx, rx, personas: Arc::clone(&self.personas) });
                self.conns.lock().unwrap().push(Arc::clone(&c));
                let boxed: Box<dyn HubConnection> = Box::new(c);
                Ok(boxed)
            })
        }
    }

    let personas = Arc::new(Mutex::new(vec![persona("ada", "Ada"), persona("kai", "Kai")]));
    let socket = Arc::new(PersonasSocket { personas: Arc::clone(&personas), conns: Default::default() });
    let client = HubClient::new(
        socket.clone(),
        Some(endpoint()),
        Arc::new(InMemorySeqStore::new(None)),
        Backoff { base_ms: 5_000, max_ms: 5_000 },
        Duration::from_secs(5),
    );
    let _task = start(cx, client.clone());
    cx.update(gpui_kit::init);
    let client_for_view = Arc::clone(&client);
    let (window, view) = cx.update(|cx| {
        gpui_kit::open_window(WindowOptions::default(), cx, move |window, cx| {
            cx.new(|cx| ShellView::new(client_for_view, window, cx))
        })
        .unwrap()
    });
    wait_for_state(cx, window, &client, |s| matches!(s, ConnectionState::Connected { .. })).await;
    let v1 = view.clone();
    cx.wait_for(window, Duration::from_secs(2), move |_, cx| v1.read(cx).state.personas.len() == 2).await;

    // Another app adds a persona; refocusing the window reloads personas.list.
    personas.lock().unwrap().push(persona("rex", "Rex"));
    gpui_kit::VisualTestContext::from_window(window, cx).deactivate_window();
    cx.update_window(window, |_, win, _| win.activate_window()).unwrap();
    let v2 = view.clone();
    cx.wait_for(window, Duration::from_secs(2), move |_, cx| {
        v2.read(cx).state.personas.iter().any(|p| p.id == "rex")
    })
    .await;

    // Reconnecting after a drop also reloads personas.list.
    personas.lock().unwrap().push(persona("vera", "Vera"));
    let conn1 = socket.conns.lock().unwrap()[0].clone();
    let _ = conn1.tx.try_send(None);
    wait_for_state(cx, window, &client, |s| matches!(s, ConnectionState::Disconnected { .. })).await;
    client.retry_now();
    wait_for_state(cx, window, &client, |s| matches!(s, ConnectionState::Connected { .. })).await;
    let v3 = view.clone();
    cx.wait_for(window, Duration::from_secs(2), move |_, cx| {
        v3.read(cx).state.personas.iter().any(|p| p.id == "vera")
    })
    .await;
}

#[gpui_kit::test]
async fn queued_session_shows_bubble_header_sidebar_and_idle_mascot(cx: &mut TestAppContext) {
    use crate::protocol::models::{PermissionMode, SessionState, SessionSummary};
    use crate::protocol::persona::PersonaSummary;
    use crate::protocol::session::{SessionEvent, SessionEventEnvelope, UserMessageMode};
    use crate::ui::mascot::MascotState;

    let socket = FakeHubSocket::new(FakeMode::Connected);
    let hub = client(socket, true);
    let _task = start(cx, hub.clone());
    cx.update(gpui_kit::init);
    let (window, view) = cx.update(|cx| {
        gpui_kit::open_window(
            WindowOptions {
                window_bounds: Some(gpui_kit::WindowBounds::Windowed(gpui_kit::Bounds::new(
                    gpui_kit::point(gpui_kit::px(0.0), gpui_kit::px(0.0)),
                    gpui_kit::size(gpui_kit::px(1280.0), gpui_kit::px(820.0)),
                ))),
                ..Default::default()
            },
            cx,
            |window, cx| cx.new(|cx| ShellView::new(hub.clone(), window, cx)),
        )
        .unwrap()
    });
    wait_for_state(cx, window, &hub, |s| matches!(s, ConnectionState::Connected { .. })).await;

    view.update(cx, |v, cx| {
        v.state.personas = vec![PersonaSummary {
            id: "kai".into(), name: "Kai".into(), role: "worker".into(), model: "sonnet".into(),
            color: None, shape: None, effort: None, permission_mode: PermissionMode::Default,
            runtime: "claude".into(), memory_chars: None,
        }].into();
        v.state.set_sessions(vec![SessionSummary {
            node_id: None,
            id: "s-q".into(), persona_id: "kai".into(), kind: None, runtime: None,
            project_dir: "/tmp/p".into(), environment: None, title: "Kai · queued task".into(),
            state: SessionState::Queued, parent_session_id: None, started_by: None, preview: None,
            model: "sonnet".into(), effort: None, permission_mode: PermissionMode::Default,
            created_at: 1, updated_at: 2,
        }]);
        v.state.set_history("s-q", &[SessionEventEnvelope {
            seq: Some(1), session_id: "s-q".into(), ts: 1,
            event: SessionEvent::UserMessage { text: "Wait for a slot".into(), mode: UserMessageMode::Queue, from: None },
        }]);
        v.state.nav.open_session("s-q".into());
        v.sidebar.expanded.insert("kai".into());
        cx.notify();
    });

    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        let texts: Vec<String> = gpui_kit::base::test_support::texts(win)
            .into_iter()
            .filter(|t| t.visible())
            .map(|t| t.text().to_string())
            .collect();
        assert!(texts.iter().any(|t| t == "Wait for a slot"), "bubble missing: {texts:?}");
        assert!(texts.iter().any(|t| t == "Queued"), "Queued chip missing: {texts:?}");
        assert!(texts.iter().any(|t| t == "Starts when a slot frees up"), "header hint missing: {texts:?}");
        assert!(
            texts.iter().any(|t| t == "Queued · Starts when a slot frees up"),
            "sidebar row subtitle missing: {texts:?}"
        );
        assert!(win.try_find("chat_header_queued").is_some());
        assert!(win.try_find("stop_session").is_some(), "stop button must allow cancelling queued session");
        assert!(win.try_find("chat_thinking_row").is_none());
    })
    .unwrap();

    // Mascot for a queued session stays at rest (Idle).
    view.read_with(cx, |v, _| {
        let s = v.state.active_session().unwrap();
        let act = v.state.session_activity(s, 10_000);
        assert_eq!(MascotState::from_activity(act), MascotState::Idle);
    });
}

/// The Board is its own entity inside the shell: its tagged elements still show up and its clicks reach it.
#[gpui_kit::test]
fn shell_hosts_the_board_entity_with_its_tags_and_handlers(cx: &mut TestAppContext) {
    use crate::state::app_state::AppRoute;
    use crate::state::board_state::BoardFilter;
    let c = client(FakeHubSocket::new(FakeMode::Connected), false);
    cx.update(gpui_kit::init);
    let (window, view) = cx.update(|cx| {
        gpui_kit::open_window(WindowOptions::default(), cx, move |window, cx| cx.new(|cx| ShellView::new(c, window, cx)))
            .expect("open shell test window")
    });
    view.update(cx, |v, cx| {
        v.state.nav.navigate(AppRoute::Board);
        cx.notify();
    });
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("refresh_board_btn").is_some());
        win.click("board_filter_blocked", cx);
    })
    .unwrap();
    view.read_with(cx, |v, cx| assert_eq!(v.board.read(cx).state.filter, BoardFilter::Blocked));

    // Routines too: the shell lays out the entity, the page's own button answers.
    view.update(cx, |v, cx| {
        v.state.nav.navigate(AppRoute::Routines);
        cx.notify();
    });
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        win.click("routine_new", cx);
    })
    .unwrap();
    view.read_with(cx, |v, cx| assert!(v.routines.read(cx).state.editing.is_some(), "New routine opens the editor"));

    // Personas: the page's «+» opens a new persona in the entity's editor.
    view.update(cx, |v, cx| {
        v.state.nav.navigate(AppRoute::Personas);
        cx.notify();
    });
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        win.click("persona_new", cx);
    })
    .unwrap();
    view.read_with(cx, |v, cx| assert!(v.personas.read(cx).editor.creating, "«+» starts a new persona"));
}
