use crate::client::ws::HubClient;
use crate::client::{Backoff, BoxFuture, ConnectionState, HubConnection, HubSocket};
use crate::i18n::es_lookup;
use crate::launch::HubEndpoint;
use crate::protocol::debate::Debate;
use crate::state::app_state::AppRoute;
use crate::stores::InMemorySeqStore;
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
struct FakeDebateHub {
    personas: Value,
    sessions: Value,
    debates: Value,
    start_reply: Option<Value>,
    close_reply: Option<Value>,
    update_reply: Option<Result<Value, String>>,
    resolve_reply: Option<Result<Value, String>>,
    redraft_reply: Option<Value>,
    recorded: Vec<(String, Value)>,
}

struct FakeConn {
    tx: Sender<Option<Result<String, String>>>,
    rx: Receiver<Option<Result<String, String>>>,
    data: Arc<Mutex<FakeDebateHub>>,
}

impl HubConnection for Arc<FakeConn> {
    fn send_text(&self, text: String) -> BoxFuture<'_, Result<(), String>> {
        Box::pin(async move {
            let req: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
            let kind = req["type"].as_str().unwrap_or_default().to_string();
            let id = req["id"].as_str().unwrap_or_default().to_string();
            let payload = req["payload"].clone();
            if kind == "hello" {
                let welcome = r#"{"type":"welcome","ts":1,"payload":{"hubVersion":"0.29.0","potionVersion":"0.1.0","lastSeq":0}}"#;
                let ack = json!({"type":"ack","ts":1,"payload":{"replyTo":id,"result":null}});
                let _ = self.tx.try_send(Some(Ok(welcome.to_string())));
                let _ = self.tx.try_send(Some(Ok(ack.to_string())));
                return Ok(());
            }
            let reply: Result<Value, String> = {
                let mut d = self.data.lock().unwrap();
                d.recorded.push((kind.clone(), payload.clone()));
                match kind.as_str() {
                    "personas.list" => Ok(d.personas.clone()),
                    "sessions.list" => Ok(d.sessions.clone()),
                    "debates.list" => Ok(d.debates.clone()),
                    "models.list" | "permissions.list" | "tasks.list" | "board.get"
                    | "plans.list" | "questions.list" => Ok(json!([])),
                    "debate.start" => Ok(d.start_reply.clone().unwrap_or_else(|| {
                        json!({
                            "id": "deb-started",
                            "topic": payload["topic"],
                            "goal": payload["goal"],
                            "personaIds": payload["personaIds"],
                            "moderatorId": payload.get("moderatorId").cloned().unwrap_or(json!("ada")),
                            "maxTurns": payload["maxTurns"],
                            "sessionIds": {},
                            "turns": [],
                            "round": 0,
                            "speaking": payload["personaIds"][0],
                            "status": "running",
                            "endedBy": null,
                            "createdAt": 100,
                            "updatedAt": 100
                        })
                    })),
                    "debate.close" => Ok(d.close_reply.clone().unwrap_or_else(|| json!(null))),
                    "debate.outcome.update" => {
                        d.update_reply.clone().unwrap_or_else(|| Ok(json!(null)))
                    }
                    "debate.outcome.resolve" => {
                        d.resolve_reply.clone().unwrap_or_else(|| Ok(json!(null)))
                    }
                    "debate.outcome.redraft" => {
                        Ok(d.redraft_reply.clone().unwrap_or_else(|| json!(null)))
                    }
                    _ => Ok(json!(null)),
                }
            };
            let msg = match reply {
                Ok(result) => json!({"type":"ack","ts":1,"payload":{"replyTo":id,"result":result}}),
                Err(message) => {
                    json!({"type":"error","ts":1,"payload":{"replyTo":id,"code":"invalid","message":message}})
                }
            };
            let _ = self.tx.try_send(Some(Ok(msg.to_string())));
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

struct FakeSocket(Arc<Mutex<FakeDebateHub>>);

impl HubSocket for FakeSocket {
    fn connect(&self, _: &str) -> BoxFuture<'_, Result<Box<dyn HubConnection>, String>> {
        Box::pin(async move {
            let (tx, rx) = unbounded();
            let boxed: Box<dyn HubConnection> =
                Box::new(Arc::new(FakeConn { tx, rx, data: Arc::clone(&self.0) }));
            Ok(boxed)
        })
    }
}

fn default_personas() -> Value {
    json!([
        {"id": "ada", "name": "Ada", "role": "coordinador", "model": "sonnet", "runtime": "claude"},
        {"id": "kai", "name": "Kai", "role": "worker", "model": "sonnet", "runtime": "claude"},
        {"id": "rex", "name": "Rex", "role": "revisor", "model": "sonnet", "runtime": "claude"}
    ])
}

async fn open_shell(
    cx: &mut TestAppContext,
    data: FakeDebateHub,
) -> (AnyWindowHandle, Entity<ShellView>, Arc<Mutex<FakeDebateHub>>, gpui_kit::Task<()>) {
    let shared = Arc::new(Mutex::new(data));
    let client = HubClient::new(
        Arc::new(FakeSocket(Arc::clone(&shared))),
        Some(HubEndpoint { url: "ws://hub/ws".into(), token: "tok".into() }),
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
            size(px(1200.0), px(900.0)),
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

fn visible_texts(win: &mut gpui_kit::Window, cx: &mut gpui_kit::App) -> Vec<String> {
    win.render_frame(cx);
    test_support::texts(win)
        .into_iter()
        .filter(|t| t.visible())
        .map(|t| t.text().to_string())
        .collect()
}

fn fixture_debates() -> Vec<Debate> {
    let path = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../protocol/examples/debates.json");
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}

#[gpui_kit::test]
async fn state_1_new_debate_form_validation_options_folder_and_moderator(cx: &mut TestAppContext) {
    let data = FakeDebateHub {
        personas: default_personas(),
        sessions: json!([{
            "id": "s1", "personaId": "kai", "projectDir": "/repo/demo-app",
            "title": "Work", "state": "idle", "parentSessionId": null,
            "model": "sonnet", "permissionMode": "default", "createdAt": 1, "updatedAt": 10
        }]),
        debates: json!([]),
        ..Default::default()
    };
    let (window, view, shared, _task) = open_shell(cx, data).await;

    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        win.click("sidebar_plus", cx);
        win.render_frame(cx);
        win.click("new_debate", cx);
        win.render_frame(cx);

        for tag in [
            "debate_goal_choose",
            "debate_goal_decision",
            "debate_goal_cards",
            "debate_goal_risks",
            "debate_goal_question",
            "debate_option_0",
            "debate_option_1",
            "debate_add_option",
        ] {
            assert!(win.try_find(tag).is_some(), "missing tag {tag}");
        }
        assert_eq!(win.find("start_debate_btn").disabled(), Some(true));

        // Add options up to 5 (button disappears at 5), then remove one.
        for _ in 0..3 {
            win.click("debate_add_option", cx);
            win.render_frame(cx);
        }
        assert!(win.try_find("debate_option_4").is_some());
        assert!(win.try_find("debate_add_option").is_none());
        win.click("debate_option_remove_4", cx);
        win.render_frame(cx);
        assert!(win.try_find("debate_option_4").is_none());
        assert!(win.try_find("debate_add_option").is_some());

        // Pick Kai & Rex (no coordinator) -> moderator picker appears.
        win.click("debate_pick_kai", cx);
        win.click("debate_pick_rex", cx);
        win.render_frame(cx);
        assert!(win.try_find("debate_moderator").is_some());
        win.click("debate_moderator_rex", cx);
        win.render_frame(cx);

        // Adding Ada (coordinator) hides moderator picker; unselecting brings it back.
        win.click("debate_pick_ada", cx);
        win.render_frame(cx);
        assert!(win.try_find("debate_moderator").is_none());
        win.click("debate_pick_ada", cx);
        win.render_frame(cx);
        assert!(win.try_find("debate_moderator").is_some());

        // Decision requires folder: without folder, Start stays disabled and no-env is hidden.
        view.update(cx, |v, cx| {
            let input = v.debates.read(cx).draft.question_input.clone();
            input.update(cx, |s, cx| s.set_value("How to store outcomes?", win, cx));
        });
        win.click("debate_goal_decision", cx);
        win.render_frame(cx);
        assert!(win.try_find("new_chat_no_env").is_none());
        assert_eq!(win.find("start_debate_btn").disabled(), Some(true));

        // Picking a folder enables Start for decision and cards.
        view.update(cx, |v, cx| {
            v.state.nav.set_draft_project_dir(Some("/repo/demo-app".into()));
            cx.notify();
        });
        win.render_frame(cx);
        assert_ne!(win.find("start_debate_btn").disabled(), Some(true));
        win.click("debate_goal_cards", cx);
        win.render_frame(cx);
        assert_ne!(win.find("start_debate_btn").disabled(), Some(true));

        // Choose requires >= 2 filled options; fill 2 and start.
        win.click("debate_goal_choose", cx);
        win.render_frame(cx);
        assert_eq!(win.find("start_debate_btn").disabled(), Some(true));
        view.update(cx, |v, cx| {
            let options: Vec<_> = v.debates.read(cx).draft.option_inputs.iter().map(|o| o.input.clone()).collect();
            options[0].update(cx, |s, cx| s.set_value("SQLite", win, cx));
            options[1].update(cx, |s, cx| s.set_value("JSON", win, cx));
        });
        win.render_frame(cx);
        assert_ne!(win.find("start_debate_btn").disabled(), Some(true));
        win.click("start_debate_btn", cx);
    })
    .unwrap();

    let v_obs = view.clone();
    cx.wait_for(window, Duration::from_secs(2), move |_, cx| {
        matches!(v_obs.read(cx).state.nav.route(), AppRoute::Debate { debate_id: Some(id) } if id == "deb-started")
    })
    .await;

    let reqs = shared.lock().unwrap().recorded.clone();
    assert!(
        reqs.iter().any(|(k, p)| {
            k == "debate.start"
                && p["goal"]["kind"] == "choose"
                && p["goal"]["question"] == "How to store outcomes?"
                && p["goal"]["options"] == json!(["SQLite", "JSON"])
                && p["moderatorId"] == "rex"
        }),
        "expected debate.start with goal and moderatorId, got {reqs:?}"
    );
}

#[gpui_kit::test]
async fn state_2_and_9_running_banner_legacy_free_and_close_without_result(cx: &mut TestAppContext) {
    let running = json!({
        "id": "deb-run",
        "topic": "Pick storage",
        "goal": {"kind": "choose", "question": "SQLite or JSON?", "options": ["SQLite", "JSON"]},
        "personaIds": ["kai", "rex"],
        "moderatorId": "rex",
        "maxTurns": 10,
        "sessionIds": {},
        "turns": [],
        "round": 0,
        "speaking": "kai",
        "status": "running",
        "endedBy": null,
        "createdAt": 10,
        "updatedAt": 10
    });
    let closed_no_outcome = json!({
        "id": "deb-run",
        "topic": "Pick storage",
        "goal": {"kind": "choose", "question": "SQLite or JSON?", "options": ["SQLite", "JSON"]},
        "personaIds": ["kai", "rex"],
        "moderatorId": "rex",
        "maxTurns": 10,
        "sessionIds": {},
        "turns": [],
        "round": 0,
        "speaking": null,
        "status": "closed",
        "endedBy": "user",
        "createdAt": 10,
        "updatedAt": 20
    });
    let legacy_free = json!({
        "id": "deb-free",
        "topic": "Old open chat",
        "goal": {"kind": "free"},
        "personaIds": ["kai", "rex"],
        "maxTurns": 10,
        "sessionIds": {},
        "turns": [],
        "round": 0,
        "speaking": null,
        "status": "closed",
        "endedBy": "user",
        "createdAt": 5,
        "updatedAt": 5
    });
    let data = FakeDebateHub {
        personas: default_personas(),
        sessions: json!([]),
        debates: json!([running, legacy_free]),
        close_reply: Some(closed_no_outcome),
        ..Default::default()
    };
    let (window, view, shared, _task) = open_shell(cx, data).await;

    view.update(cx, |v, cx| {
        v.state.nav.navigate(AppRoute::Debate { debate_id: Some("deb-run".into()) });
        cx.notify();
    });

    cx.update_window(window, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(win.try_find("debate_goal_banner").is_some());
        assert!(t.iter().any(|s| s == "Choose between options"), "texts: {t:?}");
        assert!(t.iter().any(|s| s == "SQLite or JSON?"), "texts: {t:?}");
        assert!(t.iter().any(|s| s == "SQLite"), "texts: {t:?}");
        assert!(win.try_find("close_without_outcome_btn").is_some());
        win.click("close_without_outcome_btn", cx);
    })
    .unwrap();
    cx.run_until_parked();

    let reqs = shared.lock().unwrap().recorded.clone();
    assert!(
        reqs.iter().any(|(k, p)| k == "debate.close" && p["debateId"] == "deb-run" && p["withOutcome"] == false),
        "expected debate.close with withOutcome: false, got {reqs:?}"
    );
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("debate_outcome").is_none());
        assert!(win.try_find("debate_outcome_drafting").is_none());
        assert!(win.try_find("debate_outcome_failed").is_none());
    })
    .unwrap();

    // Legacy free debate shows "Free discussion" and no outcome card.
    view.update(cx, |v, cx| {
        v.state.nav.navigate(AppRoute::Debate { debate_id: Some("deb-free".into()) });
        cx.notify();
    });
    cx.update_window(window, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(win.try_find("debate_goal_banner").is_some());
        assert!(t.iter().any(|s| s == "Free discussion"), "texts: {t:?}");
        assert!(win.try_find("debate_outcome").is_none());
    })
    .unwrap();
}

#[gpui_kit::test]
async fn state_3_drafting_shows_moderator_writing_mascot(cx: &mut TestAppContext) {
    let drafting = json!({
        "id": "deb-draft",
        "topic": "Decide storage",
        "goal": {"kind": "decision", "question": "Where to store outcomes?"},
        "personaIds": ["kai", "rex"],
        "moderatorId": "rex",
        "maxTurns": 10,
        "sessionIds": {},
        "turns": [],
        "round": 0,
        "speaking": null,
        "status": "closed",
        "endedBy": "others_passed",
        "outcome": {"status": "drafting", "moderatorId": "rex", "updatedAt": 20},
        "createdAt": 10,
        "updatedAt": 20
    });
    let (window, view, _shared, _task) = open_shell(
        cx,
        FakeDebateHub { personas: default_personas(), sessions: json!([]), debates: json!([drafting]), ..Default::default() },
    )
    .await;

    view.update(cx, |v, cx| {
        v.state.nav.navigate(AppRoute::Debate { debate_id: Some("deb-draft".into()) });
        cx.notify();
    });

    cx.update_window(window, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(win.try_find("debate_outcome_drafting").is_some());
        assert!(t.iter().any(|s| s == "Rex is drafting the result…"), "texts: {t:?}");
        let rex_mascots = test_support::find_all(win, &[], &gpui_kit::ElementId::Name("mascot_rex".into()));
        assert!(
            rex_mascots.iter().any(|m| m.value() == Some("writing")),
            "expected Rex mascot in writing activity, got {:?}",
            rex_mascots.iter().map(|m| m.value()).collect::<Vec<_>>()
        );
    })
    .unwrap();
}

#[gpui_kit::test]
async fn state_4_proposed_renders_all_four_kinds_buttons_and_sidebar_pill(cx: &mut TestAppContext) {
    let debates_val = serde_json::to_value(fixture_debates()).unwrap();
    let (window, view, _shared, _task) = open_shell(
        cx,
        FakeDebateHub { personas: default_personas(), sessions: json!([]), debates: debates_val, ..Default::default() },
    )
    .await;

    for (id, expected_snippet) in [
        ("debate-choose-1", "SQLite (bun:sqlite)"),
        ("debate-decision-1", "Persist debate outcomes in DebateRepository"),
        ("debate-cards-1", "Debate goal and outcome drafting in hub"),
        ("debate-risks-1", "Overwriting an existing decision file"),
    ] {
        view.update(cx, |v, cx| {
            v.state.nav.navigate(AppRoute::Debate { debate_id: Some(id.into()) });
            cx.notify();
        });
        cx.update_window(window, |_, win, cx| {
            let t = visible_texts(win, cx);
            assert!(win.try_find(format!("debate_result_ready_{id}")).is_some(), "missing sidebar pill for {id}");
            assert!(win.try_find("debate_outcome").is_some());
            assert!(win.try_find("debate_outcome_approve").is_some());
            assert!(win.try_find("debate_outcome_edit").is_some());
            assert!(win.try_find("debate_outcome_discard").is_some());
            assert!(t.iter().any(|s| s == "Result ready"), "texts: {t:?}");
            assert!(t.iter().any(|s| s.contains(expected_snippet)), "missing `{expected_snippet}` in {t:?}");
        })
        .unwrap();
    }
}

#[gpui_kit::test]
async fn state_5_edit_saves_via_update_and_displays_hub_validation_error(cx: &mut TestAppContext) {
    let decision = fixture_debates().into_iter().find(|d| d.id == "debate-decision-1").unwrap();
    let mut updated = decision.clone();
    if let Some(ref mut out) = updated.outcome {
        if let Some(crate::protocol::debate::DebateOutcomeDraft::Decision(ref mut dr)) = out.draft {
            dr.title = "Store debate outcomes in SQLite JSON".into();
        }
    }
    let data = FakeDebateHub {
        personas: default_personas(),
        sessions: json!([]),
        debates: json!([decision]),
        update_reply: Some(Err("invalid: title is required".into())),
        ..Default::default()
    };
    let (window, view, shared, _task) = open_shell(cx, data).await;

    view.update(cx, |v, cx| {
        v.state.nav.navigate(AppRoute::Debate { debate_id: Some("debate-decision-1".into()) });
        cx.notify();
    });

    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        win.click("debate_outcome_edit", cx);
        win.render_frame(cx);
        assert!(win.try_find("debate_outcome_editor").is_some());
        assert!(win.try_find("debate_edit_title").is_some());
        win.click("debate_outcome_save", cx);
    })
    .unwrap();
    cx.run_until_parked();

    // Hub error keeps the editor open and displays the error.
    cx.update_window(window, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(win.try_find("debate_outcome_editor").is_some());
        assert!(win.try_find("debate_outcome_error").is_some());
        assert!(t.iter().any(|s| s.contains("title is required")), "texts: {t:?}");
    })
    .unwrap();

    // Now return valid updated debate on Save -> exits editor back to State 4.
    shared.lock().unwrap().update_reply = Some(Ok(serde_json::to_value(&updated).unwrap()));
    cx.update_window(window, |_, win, cx| {
        view.update(cx, |v, cx| {
            let title = match v.debates.read(cx).draft.outcome_editor.as_ref() {
                Some(crate::ui::debate_outcome_edit::OutcomeEditorState {
                    kind: crate::ui::debate_outcome_edit::OutcomeEditKind::Decision { title, .. },
                    ..
                }) => Some(title.clone()),
                _ => None,
            };
            if let Some(title) = title {
                title.update(cx, |s, cx| s.set_value("Store debate outcomes in SQLite JSON", win, cx));
            }
        });
        win.render_frame(cx);
        win.click("debate_outcome_save", cx);
    })
    .unwrap();
    cx.run_until_parked();

    cx.update_window(window, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(win.try_find("debate_outcome_editor").is_none());
        assert!(win.try_find("debate_outcome_approve").is_some());
        assert!(t.iter().any(|s| s == "Store debate outcomes in SQLite JSON"), "texts: {t:?}");
    })
    .unwrap();
    let reqs = shared.lock().unwrap().recorded.clone();
    assert!(
        reqs.iter().any(|(k, p)| k == "debate.outcome.update" && p["draft"]["title"] == "Store debate outcomes in SQLite JSON"),
        "expected debate.outcome.update, got {reqs:?}"
    );
}

#[gpui_kit::test]
async fn state_6_approved_shows_applied_variants_and_board_link(cx: &mut TestAppContext) {
    let mut debates = fixture_debates();
    let mut approved_decision = debates.remove(1);
    approved_decision.outcome.as_mut().unwrap().status = crate::protocol::debate::DebateOutcomeStatus::Approved;
    approved_decision.outcome.as_mut().unwrap().applied =
        Some(crate::protocol::debate::DebateOutcomeApplied::Path { path: "docs/decisions/0002-storage.md".into() });

    let mut approved_cards = debates.remove(1);
    approved_cards.outcome.as_mut().unwrap().status = crate::protocol::debate::DebateOutcomeStatus::Approved;
    approved_cards.outcome.as_mut().unwrap().applied =
        Some(crate::protocol::debate::DebateOutcomeApplied::CardIds { card_ids: vec!["c1".into(), "c2".into(), "c3".into()] });

    let mut approved_choose = debates.remove(0);
    approved_choose.outcome.as_mut().unwrap().status = crate::protocol::debate::DebateOutcomeStatus::Approved;
    approved_choose.outcome.as_mut().unwrap().applied =
        Some(crate::protocol::debate::DebateOutcomeApplied::Saved { saved: true });

    let (window, view, _shared, _task) = open_shell(
        cx,
        FakeDebateHub {
            personas: default_personas(),
            sessions: json!([]),
            debates: json!([approved_decision, approved_cards, approved_choose]),
            ..Default::default()
        },
    )
    .await;

    for (id, expected) in [
        ("debate-decision-1", "Saved docs/decisions/0002-storage.md"),
        ("debate-choose-1", "Choice saved"),
        ("debate-cards-1", "3 cards added to Backlog"),
    ] {
        view.update(cx, |v, cx| {
            v.state.nav.navigate(AppRoute::Debate { debate_id: Some(id.into()) });
            cx.notify();
        });
        cx.update_window(window, |_, win, cx| {
            let t = visible_texts(win, cx);
            assert!(win.try_find("debate_outcome_applied").is_some());
            assert!(win.try_find("debate_outcome_approve").is_none());
            assert!(win.try_find("debate_outcome_edit").is_none());
            assert!(win.try_find("debate_outcome_discard").is_none());
            assert!(t.iter().any(|s| s == expected), "missing `{expected}` in {t:?}");
        })
        .unwrap();
    }

    // Cards applied banner opens the board.
    cx.update_window(window, |_, win, cx| {
        win.click("debate_outcome_open_board", cx);
    })
    .unwrap();
    cx.run_until_parked();
    view.read_with(cx, |v, _| assert_eq!(*v.state.nav.route(), AppRoute::Board));
}

#[gpui_kit::test]
async fn state_7_and_8_discarded_and_failed_support_raw_toggle_and_redraft(cx: &mut TestAppContext) {
    let choose = fixture_debates().into_iter().next().unwrap();
    let mut discarded = choose.clone();
    discarded.outcome.as_mut().unwrap().status = crate::protocol::debate::DebateOutcomeStatus::Discarded;
    let mut redrafting = choose.clone();
    redrafting.outcome = Some(crate::protocol::debate::DebateOutcome {
        status: crate::protocol::debate::DebateOutcomeStatus::Drafting,
        draft: None,
        raw: None,
        error: None,
        applied: None,
        moderator_id: "ada".into(),
        updated_at: 99,
    });
    let mut failed = fixture_debates().into_iter().nth(3).unwrap();
    failed.outcome = Some(crate::protocol::debate::DebateOutcome {
        status: crate::protocol::debate::DebateOutcomeStatus::Failed,
        draft: None,
        raw: Some("not valid json from moderator".into()),
        error: Some("Expected a single JSON object matching the schema.".into()),
        applied: None,
        moderator_id: "kai".into(),
        updated_at: 100,
    });

    let data = FakeDebateHub {
        personas: default_personas(),
        sessions: json!([]),
        debates: json!([choose, failed]),
        resolve_reply: Some(Ok(serde_json::to_value(&discarded).unwrap())),
        redraft_reply: Some(serde_json::to_value(&redrafting).unwrap()),
        ..Default::default()
    };
    let (window, view, shared, _task) = open_shell(cx, data).await;

    // State 7: Discard -> Discarded + Draft again -> Drafting.
    view.update(cx, |v, cx| {
        v.state.nav.navigate(AppRoute::Debate { debate_id: Some("debate-choose-1".into()) });
        cx.notify();
    });
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        win.click("debate_outcome_discard", cx);
    })
    .unwrap();
    cx.run_until_parked();

    cx.update_window(window, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(t.iter().any(|s| s == "Discarded"), "texts: {t:?}");
        assert!(win.try_find("debate_outcome_approve").is_none());
        assert!(win.try_find("debate_outcome_redraft").is_some());
        win.click("debate_outcome_redraft", cx);
    })
    .unwrap();
    cx.run_until_parked();

    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("debate_outcome_drafting").is_some());
    })
    .unwrap();

    // State 8: Failed -> collapsed raw output, toggle expands, Draft again calls redraft.
    view.update(cx, |v, cx| {
        v.state.nav.navigate(AppRoute::Debate { debate_id: Some("debate-risks-1".into()) });
        cx.notify();
    });
    cx.update_window(window, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(win.try_find("debate_outcome_failed").is_some());
        assert!(t.iter().any(|s| s == "Couldn't get a valid result"), "texts: {t:?}");
        assert!(win.try_find("debate_outcome_raw").is_none(), "raw text should start collapsed");
        win.click("debate_outcome_raw_toggle", cx);
        let t2 = visible_texts(win, cx);
        assert!(win.try_find("debate_outcome_raw").is_some());
        assert!(t2.iter().any(|s| s.contains("not valid json from moderator")), "texts: {t2:?}");
        win.click("debate_outcome_redraft", cx);
    })
    .unwrap();
    cx.run_until_parked();

    let reqs = shared.lock().unwrap().recorded.clone();
    assert!(reqs.iter().any(|(k, p)| k == "debate.outcome.resolve" && p["decision"] == "discard"));
    assert!(reqs.iter().any(|(k, p)| k == "debate.outcome.redraft" && p["debateId"] == "debate-choose-1"));
    assert!(reqs.iter().any(|(k, p)| k == "debate.outcome.redraft" && p["debateId"] == "debate-risks-1"));
}

#[gpui_kit::test]
async fn state_10_proposed_outcome_survives_hub_restart_and_approves(cx: &mut TestAppContext) {
    let proposed = fixture_debates().into_iter().next().unwrap();
    let mut approved = proposed.clone();
    approved.outcome.as_mut().unwrap().status = crate::protocol::debate::DebateOutcomeStatus::Approved;
    approved.outcome.as_mut().unwrap().applied =
        Some(crate::protocol::debate::DebateOutcomeApplied::Saved { saved: true });

    let data = FakeDebateHub {
        personas: default_personas(),
        sessions: json!([]),
        debates: json!([proposed]),
        resolve_reply: Some(Ok(serde_json::to_value(&approved).unwrap())),
        ..Default::default()
    };
    let (window, _view, shared, _task) = open_shell(cx, data).await;

    // Sidebar loads persisted proposed debate with "Result ready"; clicking row opens & approves it.
    cx.update_window(window, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(win.try_find("debate_result_ready_debate-choose-1").is_some());
        assert!(t.iter().any(|s| s == "Result ready"), "texts: {t:?}");
        win.click(("debate_row", 0usize), cx);
        win.render_frame(cx);
        assert!(win.try_find("debate_outcome").is_some());
        win.click("debate_outcome_approve", cx);
    })
    .unwrap();
    cx.run_until_parked();

    cx.update_window(window, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(win.try_find("debate_outcome_applied").is_some());
        assert!(t.iter().any(|s| s == "Choice saved"), "texts: {t:?}");
        assert!(win.try_find("debate_result_ready_debate-choose-1").is_none());
    })
    .unwrap();

    let reqs = shared.lock().unwrap().recorded.clone();
    assert!(reqs.iter().any(|(k, p)| {
        k == "debate.outcome.resolve"
            && p["debateId"] == "debate-choose-1"
            && p["decision"] == "approve"
    }));
}

#[test]
fn spanish_translations_cover_debates_contract() {
    for key in [
        "Choose between options",
        "Draft a decision",
        "Plan cards",
        "Find risks",
        "Free discussion",
        "What should come out of this?",
        "Add option",
        "Moderator",
        "{} is drafting the result…",
        "Result ready",
        "Approve",
        "Edit",
        "Discard",
        "Discarded",
        "Draft again",
        "Close without result",
        "Couldn't get a valid result",
        "Saved {}",
        "{} cards added to Backlog",
        "Choice saved",
    ] {
        assert!(es_lookup(key).is_some(), "missing Spanish translation for `{key}`");
    }
}

/// El menú «+» tapa lo que hay debajo: con un debate abierto, «New debate» abre el formulario y no la fila de debajo.
#[gpui_kit::test]
async fn new_debate_from_the_plus_menu_is_not_swallowed_by_the_row_below(cx: &mut TestAppContext) {
    let open = json!({
        "id": "deb-open", "topic": "Decide storage",
        "goal": {"kind": "decision", "question": "Where to store outcomes?"},
        "personaIds": ["kai", "rex"], "maxTurns": 10, "sessionIds": {}, "turns": [], "round": 0,
        "speaking": null, "status": "closed", "endedBy": "others_passed", "createdAt": 10, "updatedAt": 20
    });
    let (window, view, _shared, _task) = open_shell(
        cx,
        FakeDebateHub { personas: default_personas(), sessions: json!([]), debates: json!([open]), ..Default::default() },
    )
    .await;
    view.update(cx, |v, cx| {
        v.state.nav.navigate(AppRoute::Debate { debate_id: Some("deb-open".into()) });
        cx.notify();
    });
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        win.click("sidebar_plus", cx);
        win.render_frame(cx);
        win.click("new_debate", cx);
        win.render_frame(cx);
        assert!(win.try_find("start_debate_btn").is_some(), "New debate must open the form");
        assert!(win.try_find("debate_goal_banner").is_none());
    })
    .unwrap();
}
