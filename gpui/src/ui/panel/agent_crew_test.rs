//! Plan and subagents (docs/features/plan-y-subagentes.md): the texts, the band above the composer and the
//! Agent tab sections, with `protocol/examples/session-crew.json`.
use super::agent_crew::{context_label, crew_model_label, duration_label, status_line, tokens_label};
use crate::client::ws::HubClient;
use crate::client::{Backoff, BoxFuture, HubConnection, HubSocket};
use crate::protocol::crew::SessionCrew;
use crate::protocol::models::{PermissionMode, SessionState, SessionSummary};
use crate::protocol::HubMessage;
use crate::state::panel_state::RightPanelTab;
use crate::stores::InMemorySeqStore;
use crate::ui::shell::ShellView;
use gpui_kit::test::TestWindowExt;
use gpui_kit::{AnyWindowHandle, AppContext, Entity, TestAppContext, WindowOptions};
use std::sync::Arc;
use std::time::Duration;

fn example() -> SessionCrew {
    let raw = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../protocol/examples/session-crew.json")).unwrap();
    serde_json::from_str(&raw).unwrap()
}

#[test]
fn the_texts_of_each_subagent_follow_the_contract() {
    let crew = example();
    let line = |id: &str| status_line(crew.agents.iter().find(|a| a.id == id).unwrap());
    assert_eq!(line("t1"), "2/5 · Light/dark toggle");
    assert_eq!(line("t2"), "Starting…");
    assert_eq!(line("t3"), "Done · 1 min 35 s · 41.2k tokens");
    assert_eq!(duration_label(35_000), "35 s");
    assert_eq!(duration_label(120_000), "2 min");
    assert_eq!(duration_label(3_900_000), "1 h 5 min");
    assert_eq!(tokens_label(900), "900 tokens");
    assert_eq!(tokens_label(52_000), "52k tokens");
    assert_eq!(context_label(68_000), "34 % context");
    assert_eq!(crew_model_label("claude-sonnet-5-5", &[]), "Sonnet 5.5");
    assert_eq!(crew_model_label("sonnet", &[]), "Sonnet 5.5");
    let mut running = crew.agents.iter().find(|a| a.id == "t2").unwrap().clone();
    running.context_tokens = 5_000;
    assert_eq!(status_line(&running), "Running");
    // The crew words that mean something else elsewhere have their own Spanish.
    assert_eq!(crate::i18n::es_lookup("crew|Close"), Some("Cierre"));
    assert_eq!(crate::i18n::es_lookup("Close"), Some("Cerrar"));
}

struct NoSocket;
impl HubSocket for NoSocket {
    fn connect(&self, _: &str) -> BoxFuture<'_, Result<Box<dyn HubConnection>, String>> {
        Box::pin(async { Err("offline".to_string()) })
    }
}

fn open(cx: &mut TestAppContext) -> (AnyWindowHandle, Entity<ShellView>) {
    cx.update(gpui_kit::init);
    let client = HubClient::new(Arc::new(NoSocket), None, Arc::new(InMemorySeqStore::new(None)), Backoff::default(), Duration::from_secs(5));
    let (w, view) = cx.update(|cx| {
        gpui_kit::open_window(WindowOptions::default(), cx, move |window, cx| cx.new(|cx| ShellView::new(client, window, cx))).unwrap()
    });
    let persona = serde_json::from_value(serde_json::json!({"id": "kai", "name": "Kai", "role": "worker", "model": "sonnet"})).unwrap();
    let session = SessionSummary {
        node_id: None, id: "ses_kai_dark".into(), persona_id: "kai".into(), kind: None, runtime: None, project_dir: "/home/user/potion".into(), environment: None,
        title: "Dark mode".into(), state: SessionState::Running, parent_session_id: None, started_by: None, preview: None, model: "sonnet".into(), effort: None,
        permission_mode: PermissionMode::Default, created_at: 1, updated_at: 2,
    };
    view.update(cx, |v, cx| {
        v.state.personas = vec![persona].into();
        v.state.sessions = vec![session].into();
        v.state.nav.open_session("ses_kai_dark".into());
        cx.notify();
    });
    (w.into(), view)
}

fn texts(w: AnyWindowHandle, cx: &mut TestAppContext) -> Vec<String> {
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        gpui_kit::base::test_support::texts(win).into_iter().map(|t| t.text().to_string()).collect()
    })
    .unwrap()
}

fn has(w: AnyWindowHandle, cx: &mut TestAppContext, id: &'static str) -> bool {
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        win.try_find(id).is_some()
    })
    .unwrap()
}

#[gpui_kit::test]
fn the_band_and_the_agent_tab_show_the_plan_and_the_subagents(cx: &mut TestAppContext) {
    let (w, view) = open(cx);

    // 1 · Nothing yet: no band; the detail says so.
    view.update(cx, |v, cx| {
        v.state.panel.tab = RightPanelTab::Agent;
        cx.notify();
    });
    assert!(!has(w, cx, "crew_band"));
    assert!(has(w, cx, "crew_plan_empty") && has(w, cx, "crew_agents_empty"));

    // 2–7 · The example arrives live (9): band and detail.
    view.update(cx, |v, cx| {
        v.state.apply_hub_message(HubMessage::SessionCrew(example()));
        cx.notify();
    });
    let t = texts(w, cx);
    for want in ["Dark mode", "Delegate", "2/5 tasks", "Progress", "Subagents", "2/5 · Light/dark toggle", "Starting…", "Done · 1 min 35 s · 41.2k tokens", "Sonnet 5.5 · 34 % context", "general-purpose", "code-reviewer"] {
        assert!(t.iter().any(|s| s == want), "missing {want}: {t:?}");
    }
    for id in ["crew_band", "crew_band_title", "crew_band_phase", "crew_band_count", "crew_band_agents", "crew_plan", "crew_task_1", "crew_task_5", "crew_agent_t1", "crew_agent_t2", "crew_agent_t3"] {
        assert!(has(w, cx, id), "missing {id}");
    }
    assert!(!has(w, cx, "crew_plan_empty") && !has(w, cx, "crew_agents_empty"));

    // 3 · The button opens the detail in the Agent tab.
    view.update(cx, |v, cx| {
        v.state.panel.tab = RightPanelTab::Closed;
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        win.click("crew_band_agents", cx);
    })
    .unwrap();
    view.read_with(cx, |v, _| assert_eq!(v.state.panel.tab, RightPanelTab::Agent));

    // 8 · A finished plan says "Done".
    view.update(cx, |v, cx| {
        let mut crew = example();
        let plan = crew.plan.as_mut().unwrap();
        plan.finished = true;
        plan.done = 5;
        v.state.apply_hub_message(HubMessage::SessionCrew(crew));
        cx.notify();
    });
    let t = texts(w, cx);
    assert!(t.iter().any(|s| s == "Done") && t.iter().any(|s| s == "5/5 tasks"), "{t:?}");
}
