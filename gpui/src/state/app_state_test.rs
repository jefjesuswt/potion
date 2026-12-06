use super::app_state::AppState;
use crate::client::ConnectionState;
use crate::protocol::debate::{Debate, DebateStatus};
use crate::protocol::models::{
    NoticeLevel, PermissionRequest, PermissionResolution, Quota, SessionState, SessionSummary,
};
use crate::protocol::session::{SessionEvent, SessionEventEnvelope, UserMessageMode};
use crate::protocol::HubMessage;
use std::collections::HashMap;

fn sample_session(id: &str, updated_at: i64) -> SessionSummary {
    SessionSummary {
        node_id: None,
        id: id.into(),
        persona_id: "ada".into(),
        kind: None,
        runtime: None,
        project_dir: "/tmp/p".into(), environment: None,
        title: format!("Title {id}"),
        state: SessionState::Idle,
        parent_session_id: None, started_by: None,
        preview: None,
        model: "sonnet".into(),
        effort: None,
        permission_mode: Default::default(),
        created_at: 1,
        updated_at,
    }
}

#[test]
fn updates_sessions_permissions_quota_debates_and_notices() {
    let mut state = AppState::new(ConnectionState::NotPaired);
    state.set_sessions(vec![sample_session("s1", 10), sample_session("s2", 20)]);
    assert_eq!(state.sessions[0].id, "s2");
    assert_eq!(state.active_session().unwrap().id, "s2");

    // Unknown session triggers refresh flag
    let eff = state.apply_hub_message(HubMessage::Status {
        session_id: "s-new".into(),
        state: SessionState::Running,
        title: None,
        settings: None,
    });
    assert!(eff.refresh_sessions);

    // Known event updates preview and transcript
    state.apply_hub_message(HubMessage::Event(SessionEventEnvelope {
        seq: Some(1),
        session_id: "s1".into(),
        ts: 99,
        event: SessionEvent::UserMessage {
            text: "nuevo msg".into(),
            mode: UserMessageMode::Steer,
            from: None,
        },
    }));
    assert_eq!(state.sessions[0].id, "s1");
    assert_eq!(state.sessions[0].preview.as_deref(), Some("nuevo msg"));
    assert_eq!(state.transcripts["s1"].items.len(), 1);

    // Permissions cleared on welcome, added/resolved via events
    state.apply_hub_message(HubMessage::PermissionRequested(PermissionRequest {
        request_id: "r1".into(),
        session_id: "s1".into(),
        persona_id: "ada".into(),
        tool_name: "Bash".into(),
        display_name: None,
        description: None,
        input_summary: "ls".into(),
        blocked_path: None,
        decision_reason: None,
        default_to_no: false,
        can_remember: true,
        impact: None,
        created_at: 1,
    }));
    assert_eq!(state.permissions.len(), 1);
    state.apply_hub_message(HubMessage::PermissionResolved {
        request_id: "r1".into(),
        decision: PermissionResolution::Allow,
    });
    assert!(state.permissions.is_empty());

    // Quota & Notice
    state.apply_hub_message(HubMessage::QuotaChanged(Quota {
        status: "ok".into(),
        five_hour: None,
        seven_day: None,
        updated_at: 5,
    }));
    assert_eq!(state.quota.as_ref().unwrap().status, "ok");

    let n = state.apply_hub_message(HubMessage::Notice {
        level: NoticeLevel::Warning,
        message: "ojo".into(),
    });
    assert_eq!(n.notice, Some((NoticeLevel::Warning, "ojo".into())));

    // Debate upsert
    state.apply_hub_message(HubMessage::DebateChanged(Debate {
        id: "d1".into(),
        topic: "Tema".into(),
        goal: Default::default(),
        persona_ids: vec!["ada".into(), "kai".into()],
        moderator_id: None,
        max_turns: 4,
        session_ids: HashMap::new(),
        turns: vec![],
        round: 1,
        speaking: Some("ada".into()),
        status: DebateStatus::Running,
        ended_by: None,
        outcome: None,
        created_at: 1,
        updated_at: 2,
    }));
    assert_eq!(state.debates.len(), 1);
}

#[test]
fn personas_changed_replaces_the_persona_list() {
    let mut state = AppState::new(ConnectionState::NotPaired);
    let text = r#"{"type":"personas.changed","payload":[{"id":"nova","name":"Nova","role":"worker","model":"sonnet"}]}"#;
    state.apply_hub_message(crate::protocol::decode_hub_message(text).unwrap());
    assert_eq!(state.personas.iter().map(|p| p.id.as_str()).collect::<Vec<_>>(), vec!["nova"]);
}

#[test]
fn navigator_owns_route_and_draft() {
    use super::navigator::Navigator;
    use super::routes::AppRoute;
    let mut nav = Navigator::default();
    nav.default_to_session("s1");
    assert_eq!(*nav.route(), AppRoute::Chat { session_id: Some("s1".into()), persona_id: None });
    // Once a chat is chosen, a newer session doesn't steal the route.
    nav.default_to_session("s2");
    assert_eq!(*nav.route(), AppRoute::Chat { session_id: Some("s1".into()), persona_id: None });
    nav.start_draft(AppRoute::Chat { session_id: None, persona_id: Some("kai".into()) }, Some("/repo".into()), None);
    assert_eq!(nav.draft_project_dir(), Some("/repo"));
}

/// #45: al aprobar un plan, el hub manda los ajustes nuevos en `session.status` y el modo deja de ser Plan.
#[test]
fn session_status_with_settings_updates_the_mode() {
    use crate::protocol::models::PermissionMode;
    let mut state = AppState::new(ConnectionState::NotPaired);
    let mut s = sample_session("s1", 10);
    s.permission_mode = PermissionMode::Plan;
    state.set_sessions(vec![s]);
    let payload = serde_json::json!({ "type": "session.status", "ts": 1, "payload": {
        "sessionId": "s1", "state": "running",
        "settings": { "model": "sonnet", "effort": null, "permissionMode": "default" } } });
    let msg = crate::protocol::decode_hub_message(&payload.to_string()).expect("parses");
    state.apply_hub_message(msg);
    assert_eq!(state.sessions[0].permission_mode, PermissionMode::Default);
    assert_eq!(state.sessions[0].model, "sonnet");
}
