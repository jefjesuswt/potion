use crate::client::ws::HubClient;
use crate::client::{Backoff, BoxFuture, ConnectionState, HubConnection, HubSocket};
use crate::i18n::es_lookup;
use crate::launch::HubEndpoint;
use crate::protocol::loose::LooseRuntime;
use crate::protocol::models::{PermissionRequest, SessionKind, SessionState, SessionSummary};
use crate::protocol::persona::PersonaSummary;
use crate::state::app_state::AppRoute;
use crate::state::panel_state::RightPanelTab;
use crate::stores::InMemorySeqStore;
use crate::ui::panel::PanelHost;
use crate::ui::shell::ShellView;
use async_channel::{unbounded, Receiver, Sender};
use gpui_kit::base::test_support;
use gpui_kit::test::{TestAppContextExt, TestWindowExt};
use gpui_kit::{
    point, px, size, AnyWindowHandle, AppContext, Bounds, Entity, TestAppContext, WindowBounds,
    WindowOptions,
};
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};
use std::time::Duration;

#[derive(Default)]
pub(super) struct FakeHubData {
    pub(super) runtimes: Value,
    pub(super) loose_sessions: Value,
    pub(super) history_by_id: std::collections::HashMap<String, Value>,
    pub(super) continue_reply: Option<Value>,
    pub(super) start_reply: Option<Value>,
    pub(super) existing_sessions: Value,
    pub(super) personas: Value,
    pub(super) recorded_requests: Vec<(String, Value)>,
    pub(super) nodes: Value,
}

struct FakeLooseConn {
    tx: Sender<Option<Result<String, String>>>,
    rx: Receiver<Option<Result<String, String>>>,
    data: Arc<Mutex<FakeHubData>>,
}

impl HubConnection for Arc<FakeLooseConn> {
    fn send_text(&self, text: String) -> BoxFuture<'_, Result<(), String>> {
        Box::pin(async move {
            let req: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
            let kind = req["type"].as_str().unwrap_or_default().to_string();
            let id = req["id"].as_str().unwrap_or_default().to_string();
            let payload = req["payload"].clone();
            if kind == "hello" {
                let welcome = r#"{"type":"welcome","ts":1,"payload":{"hubVersion":"0.28.0","potionVersion":"0.1.0","lastSeq":0}}"#;
                let ack = json!({"type":"ack","ts":1,"payload":{"replyTo":id,"result":null}});
                let _ = self.tx.try_send(Some(Ok(welcome.to_string())));
                let _ = self.tx.try_send(Some(Ok(ack.to_string())));
                return Ok(());
            }
            let result = {
                let mut d = self.data.lock().unwrap();
                d.recorded_requests.push((kind.clone(), payload.clone()));
                match kind.as_str() {
                    "personas.list" => d.personas.clone(),
                    "sessions.list" => d.existing_sessions.clone(),
                    "models.list" | "debates.list" | "permissions.list" | "tasks.list"
                    | "board.get" | "plans.list" | "questions.list" | "session.history" => json!([]),
                    "loose.runtimes" => d.runtimes.clone(),
                    "nodes.list" => if d.nodes.is_null() { json!([]) } else { d.nodes.clone() },
                    "node.pair.create" => json!({"pin": "482913", "expiresAt": 4_102_444_800_000_i64}),
                    "loose.list" => d.loose_sessions.clone(),
                    "loose.history" => {
                        let sid = payload["id"].as_str().unwrap_or_default();
                        d.history_by_id
                            .get(sid)
                            .cloned()
                            .unwrap_or_else(|| json!({"messages": []}))
                    }
                    "loose.continue" => d.continue_reply.clone().unwrap_or_else(|| {
                        let rt = payload["runtime"].as_str().unwrap_or("claude");
                        let mode = payload["mode"].as_str().unwrap_or("fork");
                        let title = if mode == "fork" {
                            "Copy of Fix OAuth timeout"
                        } else {
                            "Investigate memory spike"
                        };
                        json!({
                            "id": "s-continued",
                            "personaId": format!("loose-{rt}"),
                            "kind": "loose",
                            "runtime": rt,
                            "projectDir": "/home/user/coding/potion",
                            "title": title,
                            "state": "idle",
                            "parentSessionId": null,
                            "model": "default",
                            "permissionMode": "default",
                            "createdAt": 100,
                            "updatedAt": 200
                        })
                    }),
                    "session.start" => d.start_reply.clone().unwrap_or_else(|| {
                        let pid = payload["personaId"].as_str().unwrap_or("loose-claude");
                        let rt = pid.strip_prefix("loose-").unwrap_or("claude");
                        json!({
                            "id": "s-new-loose",
                            "personaId": pid,
                            "kind": "loose",
                            "runtime": rt,
                            "projectDir": payload["projectDir"].as_str().unwrap_or(""),
                            "title": "New loose chat",
                            "state": "running",
                            "parentSessionId": null,
                            "model": "default",
                            "permissionMode": "default",
                            "createdAt": 100,
                            "updatedAt": 200
                        })
                    }),
                    _ => json!(null),
                }
            };
            let ack = json!({"type":"ack","ts":1,"payload":{"replyTo":id,"result":result}});
            let _ = self.tx.try_send(Some(Ok(ack.to_string())));
            Ok(())
        })
    }

    fn recv_text(&self) -> BoxFuture<'_, Option<Result<String, String>>> {
        Box::pin(async move { self.rx.recv().await.ok().flatten() })
    }

    fn close(&self) -> BoxFuture<'_, ()> {
        Box::pin(async move {
            let _ = self.tx.try_send(None);
        })
    }
}

struct FakeLooseSocket(Arc<Mutex<FakeHubData>>);

impl HubSocket for FakeLooseSocket {
    fn connect(&self, _: &str) -> BoxFuture<'_, Result<Box<dyn HubConnection>, String>> {
        Box::pin(async move {
            let (tx, rx) = unbounded();
            let conn = Arc::new(FakeLooseConn {
                tx,
                rx,
                data: Arc::clone(&self.0),
            });
            let boxed: Box<dyn HubConnection> = Box::new(conn);
            Ok(boxed)
        })
    }
}

pub(super) async fn open_connected_shell(
    cx: &mut TestAppContext,
    data: FakeHubData,
) -> (AnyWindowHandle, Entity<ShellView>, Arc<Mutex<FakeHubData>>, gpui_kit::Task<()>) {
    let shared = Arc::new(Mutex::new(data));
    let client = HubClient::new(
        Arc::new(FakeLooseSocket(Arc::clone(&shared))),
        Some(HubEndpoint {
            url: "ws://hub/ws".into(),
            token: "tok".into(),
        }),
        Arc::new(InMemorySeqStore::new(None)),
        Backoff { base_ms: 5_000, max_ms: 5_000 },
        Duration::from_secs(5),
    );
    let client_task = Arc::clone(&client);
    let task = cx.background_spawn(async move { client_task.run().await });
    cx.update(gpui_kit::init);
    let opts = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(Bounds::new(
            point(px(0.0), px(0.0)),
            size(px(1200.0), px(800.0)),
        ))),
        ..Default::default()
    };
    let client_view = Arc::clone(&client);
    let (window, view) = cx.update(|cx| {
        gpui_kit::open_window(opts, cx, move |window, cx| {
            cx.new(|cx| ShellView::new(client_view, window, cx))
        })
        .unwrap()
    });
    let observed = Arc::clone(&client);
    cx.wait_for(window, Duration::from_secs(2), move |_, _| {
        matches!(observed.state(), ConnectionState::Connected { .. })
    })
    .await;
    cx.run_until_parked();
    (window, view, shared, task)
}

pub(super) fn visible_texts(win: &mut gpui_kit::Window, cx: &mut gpui_kit::App) -> Vec<String> {
    win.render_frame(cx);
    test_support::texts(win)
        .into_iter()
        .filter(|t| t.visible())
        .map(|t| t.text().to_string())
        .collect()
}

fn default_runtimes_json() -> Value {
    json!([
        {"runtime": "claude", "name": "Claude Code", "canFork": true, "searched": ["/home/ana/.claude/projects"]},
        {"runtime": "agy", "name": "Antigravity", "canFork": false, "searched": ["/home/ana/.gemini/antigravity-cli/conversation_summaries.db"]}
    ])
}

fn default_sessions_json() -> Value {
    json!([
        {
            "runtime": "claude",
            "id": "cc-1",
            "title": "Fix OAuth timeout",
            "projectDir": "/home/user/coding/potion",
            "gitBranch": "fix/oauth",
            "updatedAt": 1795351200000_i64,
            "canFork": true
        },
        {
            "runtime": "agy",
            "id": "agy-1",
            "title": "Investigate memory spike",
            "projectDir": "/home/user/coding/kitto",
            "updatedAt": 1795346000000_i64,
            "canFork": false,
            "inUse": true
        }
    ])
}

#[gpui_kit::test]
async fn state_1_section_lists_sessions_filters_installed_runtimes_and_refreshes(cx: &mut TestAppContext) {
    let data = FakeHubData {
        runtimes: default_runtimes_json(),
        loose_sessions: default_sessions_json(),
        existing_sessions: json!([]),
        personas: json!([]),
        ..Default::default()
    };
    let (window, view, shared, _task) = open_connected_shell(cx, data).await;

    // Open sidebar nav menu and click "Sessions" (`loose_sessions_nav`).
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        win.click("nav_menu_row", cx);
        win.render_frame(cx);
        assert!(win.try_find("loose_sessions_nav").is_some());
        win.click("loose_sessions_nav", cx);
    })
    .unwrap();

    let v_obs = view.clone();
    cx.wait_for(window, Duration::from_secs(2), move |_, cx| {
        !v_obs.read(cx).loose.read(cx).state.loading && v_obs.read(cx).loose.read(cx).state.sessions.len() == 2
    })
    .await;

    cx.update_window(window, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(win.try_find("loose_session_row_cc-1").is_some());
        assert!(win.try_find("loose_session_row_agy-1").is_some());
        assert!(t.iter().any(|s| s == "Fix OAuth timeout"), "texts: {t:?}");
        assert!(t.iter().any(|s| s == "potion · fix/oauth"), "texts: {t:?}");
        assert!(t.iter().any(|s| s == "Claude Code"), "texts: {t:?}");
        assert!(t.iter().any(|s| s == "Antigravity"), "texts: {t:?}");
        assert!(!test_support::find_all(win, &[], &gpui_kit::ElementId::Name("loose_runtime_badge".into())).is_empty());

        // Filters only exist for installed runtimes (claude and agy, NOT opencode).
        assert!(win.try_find("loose_filter_claude").is_some());
        assert!(win.try_find("loose_filter_agy").is_some());
        assert!(win.try_find("loose_filter_opencode").is_none());

        // Filter to Claude Code.
        win.click("loose_filter_claude", cx);
        win.render_frame(cx);
        assert!(win.try_find("loose_session_row_cc-1").is_some());
        assert!(win.try_find("loose_session_row_agy-1").is_none());

        // Clear filter back to All.
        win.click("loose_filter_all", cx);
        win.render_frame(cx);
        assert!(win.try_find("loose_session_row_agy-1").is_some());

        // Reload button issues a fresh `loose.list`.
        win.click("loose_refresh", cx);
    })
    .unwrap();
    cx.run_until_parked();
    let list_calls = shared
        .lock()
        .unwrap()
        .recorded_requests
        .iter()
        .filter(|(k, _)| k == "loose.list")
        .count();
    assert!(list_calls >= 2, "expected refresh to re-fetch loose.list, got {list_calls}");
}

#[gpui_kit::test]
async fn state_2_empty_state_shows_no_sessions_and_searched_paths(cx: &mut TestAppContext) {
    let data = FakeHubData {
        runtimes: json!([
            {"runtime": "claude", "name": "Claude Code", "canFork": true, "searched": ["/home/ana/.claude/projects"]},
            {"runtime": "opencode", "name": "opencode", "canFork": true, "searched": ["/home/ana/code/shop"]}
        ]),
        loose_sessions: json!([]),
        existing_sessions: json!([]),
        personas: json!([]),
        ..Default::default()
    };
    let (window, view, _shared, _task) = open_connected_shell(cx, data).await;

    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        win.click("nav_menu_row", cx);
        win.render_frame(cx);
        win.click("loose_sessions_nav", cx);
    })
    .unwrap();

    let v_obs = view.clone();
    cx.wait_for(window, Duration::from_secs(2), move |_, cx| {
        !v_obs.read(cx).loose.read(cx).state.loading && v_obs.read(cx).loose.read(cx).state.runtimes_loaded
    })
    .await;

    cx.update_window(window, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(win.try_find("empty_state").is_some());
        assert!(t.iter().any(|s| s == "No sessions found on this machine"), "texts: {t:?}");
        assert!(t.iter().any(|s| s == "/home/ana/.claude/projects"), "texts: {t:?}");
        assert!(t.iter().any(|s| s == "/home/ana/code/shop"), "texts: {t:?}");
    })
    .unwrap();
}

#[gpui_kit::test]
async fn state_3_and_4_read_history_and_continue_in_copy_opens_forked_chat(cx: &mut TestAppContext) {
    let mut data = FakeHubData {
        runtimes: default_runtimes_json(),
        loose_sessions: default_sessions_json(),
        existing_sessions: json!([]),
        personas: json!([]),
        ..Default::default()
    };
    data.history_by_id.insert(
        "cc-1".into(),
        json!({
            "messages": [
                {"role": "user", "text": "Why does OAuth time out?"},
                {"role": "assistant", "text": "Raising the timeout to 15s fixes it."}
            ]
        }),
    );
    let (window, view, shared, _task) = open_connected_shell(cx, data).await;

    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        win.click("nav_menu_row", cx);
        win.render_frame(cx);
        win.click("loose_sessions_nav", cx);
    })
    .unwrap();
    let v_obs = view.clone();
    cx.wait_for(window, Duration::from_secs(2), move |_, cx| {
        v_obs.read(cx).loose.read(cx).state.sessions.len() == 2
    })
    .await;

    // Click row -> State 3 read-only view.
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        win.click("loose_session_row_cc-1", cx);
    })
    .unwrap();
    let v_obs2 = view.clone();
    cx.wait_for(window, Duration::from_secs(2), move |_, cx| {
        v_obs2.read(cx).loose.read(cx).state.reading.as_ref().is_some_and(|r| !r.loading && r.history.is_some())
    })
    .await;

    cx.update_window(window, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(win.try_find("loose_read_header").is_some());
        assert!(t.iter().any(|s| s == "Claude Code"), "texts: {t:?}");
        assert!(t.iter().any(|s| s == "potion · fix/oauth"), "texts: {t:?}");
        assert!(t.iter().any(|s| s.contains("Why does OAuth time out?")), "texts: {t:?}");
        assert!(t.iter().any(|s| s.contains("Raising the timeout to 15s fixes it.")), "texts: {t:?}");
        assert_eq!(win.find("loose_continue_fork").label(), Some("Continue in a copy"));
        assert!(
            t.iter().any(|s| s == "The original stays as it is; you can keep using it in its app."),
            "texts: {t:?}"
        );
        // State 4: click "Continue in a copy".
        win.click("loose_continue_fork", cx);
    })
    .unwrap();

    let v_obs3 = view.clone();
    cx.wait_for(window, Duration::from_secs(2), move |_, cx| {
        matches!(v_obs3.read(cx).state.nav.route(), AppRoute::Chat { session_id: Some(id), .. } if id == "s-continued")
    })
    .await;

    cx.update_window(window, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(win.try_find("loose_forked_from").is_some());
        assert!(t.iter().any(|s| s == "Copy of Fix OAuth timeout"), "texts: {t:?}");
        assert!(
            test_support::find_all(win, &[], &gpui_kit::ElementId::Name("loose_runtime_badge".into())).len() >= 2,
            "expected runtime badge in both chat header and sidebar row"
        );

        // Sending a message uses `session.send` like any normal session.
        view.update(cx, |v, cx| {
            v.composer.input.update(cx, |s, cx| s.set_value("hello fork", win, cx));
        });
        win.render_frame(cx);
        win.click("send_btn", cx);
    })
    .unwrap();
    cx.run_until_parked();

    let reqs = shared.lock().unwrap().recorded_requests.clone();
    assert!(
        reqs.iter().any(|(k, p)| k == "loose.continue" && p["mode"] == "fork" && p["id"] == "cc-1"),
        "expected loose.continue fork, got {reqs:?}"
    );
    assert!(
        reqs.iter().any(|(k, p)| k == "session.send" && p["sessionId"] == "s-continued" && p["text"] == "hello fork"),
        "expected session.send on forked session, got {reqs:?}"
    );
}

#[gpui_kit::test]
async fn state_5_non_forkable_shows_warning_partial_notice_just_read_and_continue_here(cx: &mut TestAppContext) {
    let mut data = FakeHubData {
        runtimes: default_runtimes_json(),
        loose_sessions: default_sessions_json(),
        existing_sessions: json!([]),
        personas: json!([]),
        ..Default::default()
    };
    data.history_by_id.insert(
        "agy-1".into(),
        json!({
            "partial": true,
            "messages": [{"role": "user", "text": "Preview snippet"}]
        }),
    );
    let (window, view, shared, _task) = open_connected_shell(cx, data).await;

    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        win.click("nav_menu_row", cx);
        win.render_frame(cx);
        win.click("loose_sessions_nav", cx);
    })
    .unwrap();
    let v_obs = view.clone();
    cx.wait_for(window, Duration::from_secs(2), move |_, cx| {
        v_obs.read(cx).loose.read(cx).state.sessions.len() == 2
    })
    .await;

    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        win.click("loose_session_row_agy-1", cx);
    })
    .unwrap();
    let v_obs2 = view.clone();
    cx.wait_for(window, Duration::from_secs(2), move |_, cx| {
        v_obs2.read(cx).loose.read(cx).state.reading.as_ref().is_some_and(|r| !r.loading && r.history.is_some())
    })
    .await;

    cx.update_window(window, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(win.try_find("loose_partial_notice").is_some());
        assert!(win.try_find("loose_in_use_warning").is_some());
        assert!(win.try_find("loose_continue_fork").is_none());
        assert_eq!(win.find("loose_continue_here").label(), Some("Continue here"));
        assert_eq!(win.find("loose_just_read").label(), Some("Just read"));
        assert!(
            t.iter().any(|s| s == "This session may be open in another app. Writing here and there at once can mix the conversation."),
            "texts: {t:?}"
        );
        assert!(t.iter().any(|s| s == "In use"), "inUse=true should highlight in-use badge: {t:?}");

        // "Just read" keeps the user in read-only mode and dismisses the warning.
        win.click("loose_just_read", cx);
        let t2 = visible_texts(win, cx);
        assert!(win.try_find("loose_in_use_warning").is_none());
        assert!(t2.iter().any(|s| s == "Reading in read-only mode."), "texts: {t2:?}");

        // "Continue here" calls loose.continue with mode "here".
        win.click("loose_continue_here", cx);
    })
    .unwrap();

    let v_obs3 = view.clone();
    cx.wait_for(window, Duration::from_secs(2), move |_, cx| {
        matches!(v_obs3.read(cx).state.nav.route(), AppRoute::Chat { session_id: Some(id), .. } if id == "s-continued")
    })
    .await;

    let reqs = shared.lock().unwrap().recorded_requests.clone();
    assert!(
        reqs.iter().any(|(k, p)| k == "loose.continue" && p["mode"] == "here" && p["id"] == "agy-1"),
        "expected loose.continue here, got {reqs:?}"
    );
}

#[gpui_kit::test]
async fn state_6_plus_menu_new_loose_session_starts_with_loose_persona_id(cx: &mut TestAppContext) {
    let data = FakeHubData {
        runtimes: json!([
            {"runtime": "claude", "name": "Claude Code", "canFork": true, "searched": []},
            {"runtime": "opencode", "name": "opencode", "canFork": true, "searched": []}
        ]),
        loose_sessions: json!([]),
        existing_sessions: json!([{
            "id": "s-existing",
            "personaId": "ada",
            "projectDir": "/code/alpha",
            "title": "Existing",
            "state": "idle",
            "parentSessionId": null,
            "model": "sonnet",
            "permissionMode": "default",
            "createdAt": 1,
            "updatedAt": 10
        }]),
        personas: json!([]),
        ..Default::default()
    };
    let (window, view, shared, _task) = open_connected_shell(cx, data).await;

    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        win.click("sidebar_plus", cx);
        win.render_frame(cx);
        assert!(win.try_find("loose_new").is_some());
        win.click("loose_new", cx);
    })
    .unwrap();

    let v_obs = view.clone();
    cx.wait_for(window, Duration::from_secs(2), move |_, cx| {
        v_obs.read(cx).loose.read(cx).state.runtimes_loaded
    })
    .await;

    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("loose_pick_runtime_claude").is_some());
        assert!(win.try_find("loose_pick_runtime_opencode").is_some());
        assert!(win.try_find("loose_pick_runtime_agy").is_none());
        assert!(win.try_find("new_chat_no_env").is_some());
        assert!(win.try_find("new_chat_browse_folder").is_some());

        win.click("loose_pick_runtime_opencode", cx);
        view.update(cx, |v, cx| {
            v.composer.input.update(cx, |s, cx| s.set_value("check tests", win, cx));
        });
        win.render_frame(cx);
        win.click("send_btn", cx);
    })
    .unwrap();

    let v_obs2 = view.clone();
    cx.wait_for(window, Duration::from_secs(2), move |_, cx| {
        matches!(v_obs2.read(cx).state.nav.route(), AppRoute::Chat { session_id: Some(id), .. } if id == "s-new-loose")
    })
    .await;

    let reqs = shared.lock().unwrap().recorded_requests.clone();
    assert!(
        reqs.iter().any(|(k, p)| {
            k == "session.start"
                && p["personaId"] == "loose-opencode"
                && p["projectDir"] == "/code/alpha"
                && p["text"] == "check tests"
        }),
        "expected session.start for loose-opencode, got {reqs:?}"
    );
}

#[gpui_kit::test]
async fn sidebar_shows_loose_sessions_with_runtime_badge_and_unknown_persona_is_safe(cx: &mut TestAppContext) {
    let (window, view, _shared, _task) = open_connected_shell(
        cx,
        FakeHubData {
            runtimes: json!([]),
            loose_sessions: json!([]),
            existing_sessions: json!([]),
            personas: json!([]),
            ..Default::default()
        },
    )
    .await;

    view.update(cx, |v, cx| {
        v.state.personas = vec![PersonaSummary {
            id: "ada".into(),
            name: "Ada".into(),
            role: "coordinador".into(),
            model: "sonnet".into(),
            color: None,
            shape: None,
            effort: None,
            permission_mode: Default::default(),
            runtime: "claude".into(),
            memory_chars: None,
        }].into();
        v.state.set_sessions(vec![
            SessionSummary {
                node_id: None,
                id: "s-loose-1".into(),
                persona_id: LooseRuntime::Claude.persona_id().into(),
                kind: Some(SessionKind::Loose),
                runtime: Some("claude".into()),
                project_dir: "/repo/app".into(), environment: None,
                title: "Copy of Refactor auth".into(),
                state: SessionState::Idle,
                parent_session_id: None, started_by: None,
                preview: None,
                model: "default".into(),
                effort: None,
                permission_mode: Default::default(),
                created_at: 10,
                updated_at: 20,
            },
            SessionSummary {
                node_id: None,
                id: "s-orphan".into(),
                persona_id: "ghost-persona".into(),
                kind: None,
                runtime: None,
                project_dir: "/repo/other".into(), environment: None,
                title: "Orphan session".into(),
                state: SessionState::Idle,
                parent_session_id: None, started_by: None,
                preview: None,
                model: "sonnet".into(),
                effort: None,
                permission_mode: Default::default(),
                created_at: 5,
                updated_at: 15,
            },
        ]);
        std::rc::Rc::make_mut(&mut v.state.permissions).push(PermissionRequest {
            request_id: "pr-1".into(),
            session_id: "s-loose-1".into(),
            persona_id: "loose-claude".into(),
            tool_name: "Bash".into(),
            display_name: None,
            description: None,
            input_summary: "rm -rf build".into(),
            blocked_path: None,
            decision_reason: None,
            default_to_no: false,
            can_remember: true,
            impact: Some("rm deletes 2 files (8 KB): build".into()),
            created_at: 21,
        });
        PanelHost::on_select_panel_tab(v, RightPanelTab::Agent, cx);
        cx.notify();
    });

    cx.update_window(window, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(win.try_find("session_row_s-loose-1").is_some());
        assert!(win.try_find("session_row_s-orphan").is_some());
        assert!(!test_support::find_all(win, &[], &gpui_kit::ElementId::Name("loose_runtime_badge".into())).is_empty());
        assert!(win.try_find("loose_forked_from").is_some());
        assert!(t.iter().any(|s| s == "Claude Code wants to use Bash"), "texts: {t:?}");
        // Blast radius: what allowing it would lose, in the card (docs/features/blast-radius.md).
        assert!(win.try_find("perm_impact_pr-1").is_some());
    })
    .unwrap();
}

#[gpui_kit::test]
async fn state_1_loading_and_missing_folder_error_display_cleanly(cx: &mut TestAppContext) {
    let (window, view, _shared, _task) = open_connected_shell(
        cx,
        FakeHubData {
            runtimes: json!([]),
            loose_sessions: json!([]),
            existing_sessions: json!([]),
            personas: json!([]),
            ..Default::default()
        },
    )
    .await;

    // While `loose.list` is still running (slow opencode CLI), show loading state without empty_state.
    view.update(cx, |v, cx| {
        v.state.nav.navigate(AppRoute::LooseSessions);
        v.loose.update(cx, |l, _| l.state.loading = true);
        cx.notify();
    });
    cx.update_window(window, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(win.try_find("loose_loading_indicator").is_some());
        assert!(win.try_find("loose_loading_body").is_some());
        assert!(win.try_find("empty_state").is_none());
        assert!(t.iter().any(|s| s == "Loading sessions…"), "texts: {t:?}");
    })
    .unwrap();

    // If `loose.continue` fails because the project folder no longer exists, show "Folder missing".
    view.update(cx, |v, cx| {
        let s: crate::protocol::loose::LooseSession = serde_json::from_value(json!({
            "runtime": "claude",
            "id": "cc-gone",
            "title": "Old repo chat",
            "projectDir": "/deleted/repo",
            "updatedAt": 1795351200000_i64,
            "canFork": true
        }))
        .unwrap();
        let loose = v.loose.clone();
        loose.update(cx, |l, _| l.state.open_session(s));
        loose.update(cx, |l, _| if let Some(read) = l.state.reading.as_mut() {
            read.loading = false;
            read.history = Some(crate::protocol::loose::LooseHistory {
                messages: vec![],
                partial: None,
            });
            read.continue_error = Some("not_found: Project folder not found".into());
        });
        v.state.nav.navigate(AppRoute::LooseSessionRead);
        cx.notify();
    });
    cx.update_window(window, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(
            t.iter().any(|s| s.contains("Folder missing")),
            "expected Folder missing banner, texts: {t:?}"
        );
    })
    .unwrap();
}

#[test]
fn spanish_translations_cover_loose_sessions_contract() {
    for key in [
        "Sessions",
        "No sessions found on this machine",
        "Continue in a copy",
        "The original stays as it is; you can keep using it in its app.",
        "Continue here",
        "Just read",
        "This session may be open in another app. Writing here and there at once can mix the conversation.",
        "Loading sessions…",
        "Start a session without a persona",
    ] {
        assert!(es_lookup(key).is_some(), "missing Spanish translation for `{key}`");
    }
}
