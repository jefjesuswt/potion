//! Machines (nodes) in the desktop client: states 1, 4, 6, 7 and 8 of `docs/features/sesiones.md` (ADR 0046).
use super::loose_test::{open_connected_shell, visible_texts, FakeHubData};
use crate::protocol::nodes::NodeSummary;
use crate::protocol::{decode_hub_message, HubMessage};
use crate::state::app_state::{AppRoute, AppState, SettingsSection};
use crate::state::nodes_state::{machine_label, node_detail, node_pair_command, node_status_text};
use crate::client::ConnectionState;
use crate::ui::sidebar::SidebarHost;
use gpui_kit::test::{TestAppContextExt, TestWindowExt};
use gpui_kit::{AppContext, TestAppContext};
use serde_json::{json, Value};
use std::time::Duration;

const NOW: i64 = 1_795_351_200_000;

fn node(id: &str, name: &str, online: bool, seen_min_ago: i64) -> NodeSummary {
    NodeSummary {
        id: id.into(),
        name: name.into(),
        online,
        last_seen_at: Some(NOW - seen_min_ago * 60_000),
        version: Some("0.2.0".into()),
        runtimes: vec!["claude".into()],
    }
}

fn nodes_json() -> Value {
    json!([
        {"id": "n-lap", "name": "laptop", "online": true, "lastSeenAt": NOW, "version": "0.2.0", "runtimes": ["claude"]},
        {"id": "n-desk", "name": "desk", "online": false, "lastSeenAt": NOW - 300_000, "runtimes": ["claude"]}
    ])
}

fn sessions_on_machines() -> Value {
    json!([
        {"runtime": "claude", "id": "main-1", "title": "Hub work", "projectDir": "/home/ana/code/potion", "updatedAt": NOW, "canFork": true},
        {"runtime": "claude", "id": "lap-1", "title": "Laptop work", "projectDir": "/home/ana/code/kitto", "updatedAt": NOW - 1000, "canFork": true, "nodeId": "n-lap"},
        {"runtime": "claude", "id": "desk-1", "title": "Desk work", "projectDir": "/home/ana/code/shop", "updatedAt": NOW - 2000, "canFork": true, "nodeId": "n-desk"}
    ])
}

fn runtimes_on_machines() -> Value {
    json!([
        {"runtime": "claude", "name": "Claude Code", "canFork": true, "searched": []},
        {"runtime": "agy", "name": "Antigravity", "canFork": false, "searched": []},
        {"runtime": "claude", "name": "Claude Code", "canFork": true, "searched": [], "nodeId": "n-lap"}
    ])
}

#[test]
fn machine_names_states_and_pair_command() {
    let laptop = node("n-lap", "laptop", true, 0);
    let desk = node("n-desk", "desk", false, 5);
    assert_eq!(machine_label(None, &[]), None);
    assert_eq!(machine_label(None, std::slice::from_ref(&laptop)).as_deref(), Some("This machine"));
    assert_eq!(machine_label(Some("n-desk"), std::slice::from_ref(&desk)).as_deref(), Some("desk · offline"));
    assert_eq!(node_status_text(&laptop, NOW), "Online");
    assert_eq!(node_status_text(&desk, NOW), "Offline · seen 5 min ago");
    assert_eq!(node_detail(&laptop, NOW), "Online · Claude Code · v0.2.0");
    assert_eq!(node_pair_command(Some("ws://192.168.0.182:7317/ws"), "482913"), "potion-hub node pair ws://192.168.0.182:7317/ws 482913");
}

#[test]
fn one_runtime_filter_per_runtime_with_several_machines() {
    let runtimes: Vec<crate::protocol::loose::LooseRuntimeInfo> = serde_json::from_value(runtimes_on_machines()).unwrap();
    let state = crate::state::loose_state::LooseSessionsState { runtimes, ..Default::default() };
    let names: Vec<&str> = state.filter_runtimes().iter().map(|r| r.name.as_str()).collect();
    assert_eq!(names, ["Claude Code", "Antigravity"], "Claude Code is on two machines but has one filter");
}

#[test]
fn nodes_changed_replaces_the_machine_list() {
    let msg = decode_hub_message(&format!(r#"{{"type":"nodes.changed","ts":1,"payload":{}}}"#, nodes_json())).unwrap();
    let mut app = AppState::new(ConnectionState::NotPaired);
    app.apply_hub_message(msg.clone());
    assert!(matches!(msg, HubMessage::NodesChanged(_)));
    assert_eq!(app.nodes.iter().map(|n| n.name.as_str()).collect::<Vec<_>>(), ["laptop", "desk"]);
    assert!(!app.nodes[1].online);
}

#[gpui_kit::test]
async fn state_1_list_shows_machines_and_filters_by_machine(cx: &mut TestAppContext) {
    let data = FakeHubData { runtimes: runtimes_on_machines(), loose_sessions: sessions_on_machines(), nodes: nodes_json(), ..Default::default() };
    let (window, view, _shared, _task) = open_connected_shell(cx, data).await;
    cx.update_window(window, |_, _, cx| view.update(cx, |v, cx| { SidebarHost::on_navigate(v, AppRoute::LooseSessions, cx); })).unwrap();
    let v_obs = view.clone();
    cx.wait_for(window, Duration::from_secs(2), move |_, cx| v_obs.read(cx).loose.read(cx).state.sessions.len() == 3 && v_obs.read(cx).state.nodes.len() == 2).await;
    cx.update_window(window, |_, win, cx| {
        let texts = visible_texts(win, cx);
        let badges = gpui_kit::base::test_support::find_all(win, &[], &gpui_kit::ElementId::Name("loose_machine".into()));
        assert_eq!(badges.len(), 2, "a machine badge on the hub's row and on the laptop's");
        assert!(win.try_find("loose_machine_offline").is_some(), "offline badge");
        assert!(texts.iter().any(|t| t == "desk · offline"), "{texts:?}");
        // One runtime filter per runtime, not one per machine.
        win.click("loose_filter_machine_n-lap", cx);
        win.render_frame(cx);
        assert!(win.try_find("loose_session_row_lap-1").is_some());
        assert!(win.try_find("loose_session_row_main-1").is_none());
        assert!(win.try_find("loose_session_row_desk-1").is_none());
    })
    .unwrap();
}

#[gpui_kit::test]
async fn state_7_session_on_an_offline_machine_is_read_only(cx: &mut TestAppContext) {
    let data = FakeHubData { runtimes: runtimes_on_machines(), loose_sessions: sessions_on_machines(), nodes: nodes_json(), ..Default::default() };
    let (window, view, shared, _task) = open_connected_shell(cx, data).await;
    cx.update_window(window, |_, _, cx| view.update(cx, |v, cx| { SidebarHost::on_navigate(v, AppRoute::LooseSessions, cx); })).unwrap();
    let v_obs = view.clone();
    cx.wait_for(window, Duration::from_secs(2), move |_, cx| v_obs.read(cx).loose.read(cx).state.sessions.len() == 3 && v_obs.read(cx).state.nodes.len() == 2).await;
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        win.click("loose_session_row_desk-1", cx);
    })
    .unwrap();
    cx.run_until_parked();
    cx.update_window(window, |_, win, cx| {
        let texts = visible_texts(win, cx);
        assert!(win.try_find("loose_offline_note").is_some(), "{texts:?}");
        assert!(texts.iter().any(|t| t == "desk is offline. The conversation continues when it reconnects."));
        assert!(win.try_find("loose_continue_fork").is_none());
    })
    .unwrap();
    let reqs = shared.lock().unwrap().recorded_requests.clone();
    assert!(reqs.iter().any(|(k, p)| k == "loose.history" && p["nodeId"] == "n-desk"), "{reqs:?}");
}

#[gpui_kit::test]
async fn state_4_continuing_a_laptop_session_goes_to_the_laptop(cx: &mut TestAppContext) {
    let data = FakeHubData { runtimes: runtimes_on_machines(), loose_sessions: sessions_on_machines(), nodes: nodes_json(), ..Default::default() };
    let (window, view, shared, _task) = open_connected_shell(cx, data).await;
    cx.update_window(window, |_, _, cx| view.update(cx, |v, cx| { SidebarHost::on_navigate(v, AppRoute::LooseSessions, cx); })).unwrap();
    let v_obs = view.clone();
    cx.wait_for(window, Duration::from_secs(2), move |_, cx| v_obs.read(cx).loose.read(cx).state.sessions.len() == 3).await;
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        win.click("loose_session_row_lap-1", cx);
    })
    .unwrap();
    cx.run_until_parked();
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        win.click("loose_continue_fork", cx);
    })
    .unwrap();
    cx.run_until_parked();
    let reqs = shared.lock().unwrap().recorded_requests.clone();
    assert!(reqs.iter().any(|(k, p)| k == "loose.continue" && p["nodeId"] == "n-lap"), "{reqs:?}");
}

#[gpui_kit::test]
async fn state_6_new_session_on_a_node(cx: &mut TestAppContext) {
    let data = FakeHubData {
        runtimes: runtimes_on_machines(),
        loose_sessions: json!([]),
        nodes: nodes_json(),
        existing_sessions: json!([]),
        personas: json!([]),
        ..Default::default()
    };
    let (window, view, shared, _task) = open_connected_shell(cx, data).await;
    cx.update_window(window, |_, _, cx| {
        view.update(cx, |v, cx| {
            SidebarHost::on_navigate(v, AppRoute::NewLooseSession { runtime: None }, cx);
        })
    })
    .unwrap();
    let v_obs = view.clone();
    cx.wait_for(window, Duration::from_secs(2), move |_, cx| v_obs.read(cx).loose.read(cx).state.runtimes_loaded && v_obs.read(cx).state.nodes.len() == 2).await;
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("loose_pick_machine").is_some());
        assert!(win.try_find("loose_pick_runtime_agy").is_some(), "the hub's machine has Antigravity");
        win.click("loose_pick_machine_n-lap", cx);
        win.render_frame(cx);
        assert!(win.try_find("loose_pick_runtime_agy").is_none(), "the laptop only has Claude Code");
        assert!(win.try_find("loose_pick_runtime_claude").is_some());
        // This computer's folder picker would show this computer's folders, not the laptop's.
        assert!(win.try_find("new_chat_browse_folder").is_none());
        view.update(cx, |v, cx| v.composer.input.update(cx, |s, cx| s.set_value("run the tests", win, cx)));
        win.render_frame(cx);
        win.click("send_btn", cx);
    })
    .unwrap();
    cx.run_until_parked();
    let reqs = shared.lock().unwrap().recorded_requests.clone();
    assert!(
        reqs.iter().any(|(k, p)| k == "session.start" && p["nodeId"] == "n-lap" && p["personaId"] == "loose-claude"),
        "{reqs:?}"
    );
    // A machine that is off can't take the first message.
    cx.update_window(window, |_, win, cx| {
        view.update(cx, |v, _| v.state.nav.start_draft(AppRoute::NewLooseSession { runtime: None }, None, None));
        win.render_frame(cx);
        win.click("loose_pick_machine_n-desk", cx);
        let texts = visible_texts(win, cx);
        assert!(win.try_find("composer_offline_notice").is_some(), "{texts:?}");
    })
    .unwrap();
}

#[gpui_kit::test]
async fn state_8_machines_in_settings(cx: &mut TestAppContext) {
    let data = FakeHubData { nodes: nodes_json(), ..Default::default() };
    let (window, view, shared, _task) = open_connected_shell(cx, data).await;
    let v_obs = view.clone();
    cx.wait_for(window, Duration::from_secs(2), move |_, cx| v_obs.read(cx).state.nodes.len() == 2).await;
    cx.update_window(window, |_, win, cx| {
        view.update(cx, |v, cx| SidebarHost::on_open_settings_at(v, SettingsSection::Hub, win, cx));
        win.render_frame(cx);
        assert!(win.try_find("nodes_section").is_some());
        assert!(win.try_find("node_row_n-lap").is_some());
        let texts = visible_texts(win, cx);
        assert!(texts.iter().any(|t| t == "Online · Claude Code · v0.2.0"), "{texts:?}");
        win.click("node_pair", cx);
    })
    .unwrap();
    cx.run_until_parked();
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        // Below the fold in the test window: present, not necessarily on screen.
        let texts: Vec<String> = gpui_kit::base::test_support::texts(win).into_iter().map(|t| t.text().to_string()).collect();
        assert!(win.try_find("node_pair_pin").is_some(), "{texts:?}");
        assert!(texts.iter().any(|t| t.starts_with("potion-hub node pair ") && t.ends_with(" 482913")), "{texts:?}");
        win.click("node_remove_n-desk", cx);
    })
    .unwrap();
    cx.run_until_parked();
    let reqs = shared.lock().unwrap().recorded_requests.clone();
    assert!(reqs.iter().any(|(k, p)| k == "node.remove" && p["nodeId"] == "n-desk"), "{reqs:?}");
}
