//! The Agent tab of the right panel inside the real shell (docs/features/panel-agente.md).
use crate::client::ws::HubClient;
use crate::client::{Backoff, BoxFuture, HubConnection, HubSocket};
use crate::protocol::models::{PermissionMode, SessionState, SessionSummary};
use crate::protocol::persona::PersonaSummary;
use crate::protocol::plan::PlanReview;
use crate::protocol::terminal::{BackgroundTask, TaskStatus};
use crate::protocol::workspace::{ChangedFile, WorkspaceChanges};
use crate::state::panel_state::RightPanelTab;
use crate::stores::InMemorySeqStore;
use crate::ui::shell::ShellView;
use gpui_kit::test::TestWindowExt;
use gpui_kit::{AppContext, TestAppContext, WindowOptions};
use std::sync::Arc;
use std::time::Duration;

struct NoSocket;
impl HubSocket for NoSocket {
    fn connect(&self, _: &str) -> BoxFuture<'_, Result<Box<dyn HubConnection>, String>> {
        Box::pin(async { Err("offline".to_string()) })
    }
}

fn plan() -> PlanReview {
    let raw = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../protocol/examples/plan-reviews.json")).unwrap();
    let mut list: Vec<PlanReview> = serde_json::from_str(&raw).unwrap();
    list.remove(0)
}

fn session() -> SessionSummary {
    SessionSummary {
        node_id: None,
        id: "s-1".into(), persona_id: "kai".into(), kind: None, runtime: None, project_dir: "/home/user/potion".into(), environment: None, title: "README plan".into(),
        state: SessionState::WaitingPermission, parent_session_id: None, started_by: None, preview: Some("Presenting the plan".into()),
        model: "sonnet".into(), effort: None, permission_mode: PermissionMode::Plan, created_at: 1, updated_at: 2,
    }
}

fn persona() -> PersonaSummary {
    serde_json::from_value(serde_json::json!({"id": "kai", "name": "Kai", "role": "worker", "model": "sonnet"})).unwrap()
}

fn texts(win: &mut gpui_kit::Window, cx: &mut gpui_kit::App) -> Vec<String> {
    win.render_frame(cx);
    gpui_kit::base::test_support::texts(win).into_iter().filter(|t| t.visible()).map(|t| t.text().to_string()).collect()
}

#[gpui_kit::test]
fn agent_tab_summarises_the_session_and_opens_the_plan_in_the_panel(cx: &mut TestAppContext) {
    cx.update(gpui_kit::init);
    let client = HubClient::new(Arc::new(NoSocket), None, Arc::new(InMemorySeqStore::new(None)), Backoff::default(), Duration::from_secs(5));
    let (w, view) = cx.update(|cx| {
        gpui_kit::open_window(WindowOptions::default(), cx, move |window, cx| cx.new(|cx| ShellView::new(client, window, cx))).unwrap()
    });
    view.update(cx, |v, cx| {
        v.state.personas = vec![persona()].into();
        v.state.sessions = vec![session()].into();
        v.state.nav.open_session("s-1".into());
        v.plan.update(cx, |p, cx| p.apply_changed(plan(), cx));
        v.state.panel.tab = RightPanelTab::Agent;
        v.state.panel.changes = Some(WorkspaceChanges {
            project_dir: "/home/user/potion".into(), is_git: true, branch: Some("feat/readme".into()),
            worktree: None,
            chat: None,
            files: vec![
                ChangedFile { path: "README.md".into(), status: "A".into(), added: 38, removed: 0 },
                ChangedFile { path: "math.ts".into(), status: "M".into(), added: 3, removed: 3 },
            ],
        });
        v.state.panel.tasks = vec![BackgroundTask { session_id: "s-1".into(), task_id: "b1".into(), description: "bun test --watch".into(), status: TaskStatus::Running, started_at: 1, ended_at: None }];
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        for want in ["Now", "Environment", "Context", "Plan", "Changes", "Tasks", "Waiting for your review", "+41", "−3"] {
            assert!(t.iter().any(|s| s == want), "missing {want}: {t:?}");
        }
    })
    .unwrap();
    // `agent_plan_row` is a clickable row (not a Button), which the test support can't click.
    view.update(cx, |v, cx| crate::ui::plan::PlanCardHost::on_open_plan(v, "plan-1".into(), cx));
    view.read_with(cx, |v, cx| {
        assert_eq!(v.plan.read(cx).state.open.as_ref().map(|d| d.plan_id.as_str()), Some("plan-1"));
        assert_eq!(v.state.panel.tab, RightPanelTab::Agent, "the plan opens in the panel, not in the centre");
    });
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("plan_approve").is_some(), "the plan document is in the panel");
        assert!(win.try_find("plan_open_plan-1").is_some(), "the chat (with its plan card) stays in the centre");
        win.click("plan_back", cx);
    })
    .unwrap();
    view.read_with(cx, |v, cx| assert!(v.plan.read(cx).state.open.is_none()));
}

fn artifacts() -> Vec<crate::protocol::browser::Artifact> {
    let raw = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../protocol/examples/artifacts.json")).unwrap();
    let mut list: Vec<crate::protocol::browser::Artifact> = serde_json::from_str(&raw).unwrap();
    for a in &mut list {
        a.project_dir = "/home/user/potion".into();
    }
    // `demo` is this session's; `landing` has no session and must not show.
    list[0].versions.iter_mut().for_each(|v| v.session_id = Some("s-1".into()));
    list
}

#[test]
fn a_plugin_connector_goes_by_its_server_name() {
    use crate::ui::panel::agent::connector_label;
    assert_eq!(connector_label("plugin:chrome-devtools-mcp:chrome-devtools"), "chrome-devtools");
    assert_eq!(connector_label("plugin:slack:slack"), "slack");
    assert_eq!(connector_label("claude.ai Google Drive"), "claude.ai Google Drive");
    assert_eq!(connector_label("hallar"), "hallar");
}

#[gpui_kit::test]
fn agent_tab_lists_the_session_outputs_and_its_connectors(cx: &mut TestAppContext) {
    use crate::protocol::connectors::McpConnector;
    cx.update(gpui_kit::init);
    let client = HubClient::new(Arc::new(NoSocket), None, Arc::new(InMemorySeqStore::new(None)), Backoff::default(), Duration::from_secs(5));
    let (w, view) = cx.update(|cx| {
        gpui_kit::open_window(WindowOptions::default(), cx, move |window, cx| cx.new(|cx| ShellView::new(client, window, cx))).unwrap()
    });
    let connector = |name: &str, status: &str| McpConnector { name: name.into(), status: status.into(), source: None };
    view.update(cx, |v, cx| {
        v.state.personas = vec![persona()].into();
        v.state.sessions = vec![session()].into();
        v.state.nav.open_session("s-1".into());
        v.state.panel.tab = RightPanelTab::Agent;
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        for want in ["Outputs", "Connectors"] {
            assert!(t.iter().any(|s| s == want), "missing {want}: {t:?}");
        }
        assert!(win.try_find("agent_outputs_empty").is_some() && win.try_find("agent_connectors_empty").is_some());
    })
    .unwrap();
    view.update(cx, |v, cx| {
        v.state.artifacts.merge_project("/home/user/potion", artifacts());
        let event = crate::protocol::connectors::SessionConnectors {
            session_id: "s-1".into(),
            connectors: vec![connector("potion", "connected"), connector("linear", "needs-auth"), connector("postgres", "failed"), connector("odd", "weird")],
        };
        v.state.apply_hub_message(crate::protocol::HubMessage::SessionConnectors(event));
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        let t: Vec<String> = {
            win.render_frame(cx);
            gpui_kit::base::test_support::texts(win).into_iter().map(|t| t.text().to_string()).collect()
        };
        for want in ["v2", "Connected", "Needs sign-in", "Failed", "weird"] {
            assert!(t.iter().any(|s| s == want), "missing {want}: {t:?}");
        }
        for id in ["agent_output_demo", "agent_connector_potion", "agent_connector_linear", "agent_connector_postgres", "agent_connector_odd"] {
            assert!(win.try_find(id).is_some(), "missing {id}");
        }
        assert!(win.try_find("agent_output_landing").is_none(), "an artifact of no session is not this session's output");
        assert!(win.try_find("agent_outputs_empty").is_none() && win.try_find("agent_connectors_empty").is_none());
    })
    .unwrap();
    // `agent_output_demo` is a clickable row (not a Button): call what its click calls.
    view.update(cx, |v, cx| crate::ui::panel::agent::AgentHost::on_open_output(v, "/home/user/potion".into(), "demo".into(), cx));
    view.read_with(cx, |v, _| {
        assert_eq!(
            *v.state.nav.route(),
            crate::state::app_state::AppRoute::ArtifactView { project_dir: "/home/user/potion".into(), name: "demo".into() }
        );
    });
}
