use super::board::{Actor, Card, CardStatus};
use super::debate::{Debate, DebateOutcomeApplied, DebateOutcomeDraft, DebateOutcomeStatus, RiskSeverity, StoredDebateGoal};
use super::eval::EvalResult;
use super::loose::{LooseHistory, LooseMessageRole, LooseRuntime, LooseRuntimeInfo, LooseSession};
use super::memory::{MemoryProposal, MemoryProposalStatus};
use super::models::{
    FolderListing, GithubRepo, PermissionMode, PermissionRequest, Quota, SessionKind,
    SessionSettings, SessionSummary,
};
use super::persona::PersonaSummary;
use super::plan::{PlanAuthor, PlanReview, PlanStatus, PlanVersion};
use super::requests::{HelloPayload, PresencePayload, session_configure_payload};
use super::routine::{Routine, RoutineSchedule};
use super::session::{MessageFrom, SessionEvent, SessionEventEnvelope};
use super::terminal::{BackgroundTask, TerminalInfo};
use super::workspace::{MemoryNote, WorkspaceChanges};
use super::{HubMessage, decode_hub_message, encode_client_request};
use serde::de::DeserializeOwned;
use std::collections::HashSet;
use std::path::PathBuf;

fn read_example<T: DeserializeOwned>(name: &str) -> T {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("protocol")
        .join("examples");
    let raw = std::fs::read_to_string(dir.join(name))
        .unwrap_or_else(|e| panic!("failed to read fixture {name}: {e}"));
    serde_json::from_str(&raw).unwrap_or_else(|e| panic!("failed to parse fixture {name}: {e}"))
}

#[test]
fn parses_all_15_protocol_examples_strictly() {
    let personas: Vec<PersonaSummary> = read_example("personas.json");
    assert_eq!(personas[0].id, "ada");

    let sessions: Vec<SessionSummary> = read_example("sessions.json");
    assert!(!sessions.is_empty());

    let permissions: Vec<PermissionRequest> = read_example("permissions.json");
    assert!(permissions.iter().any(|p| p.default_to_no));

    let quota: Quota = read_example("quota.json");
    assert_eq!(quota.five_hour.unwrap().utilization, 0.72);

    let folders: FolderListing = read_example("folders.json");
    assert_eq!(
        folders.entries.iter().map(|e| e.is_git).collect::<Vec<_>>(),
        vec![true, false, true]
    );

    let repos: Vec<GithubRepo> = read_example("github-repos.json");
    assert_eq!(repos[0].name(), "potion");

    let changes: WorkspaceChanges = read_example("session-changes.json");
    assert_eq!(changes.files[1].added, 41);

    let memory: Vec<MemoryNote> = read_example("persona-memory.json");
    assert_eq!(memory[1].hook, "kvm-turn");

    let cards: Vec<Card> = read_example("board.json");
    let statuses: HashSet<CardStatus> = cards.iter().map(|c| c.status).collect();
    assert_eq!(statuses.len(), 7);
    let card4 = cards.iter().find(|c| c.id == "card-4").unwrap();
    assert_eq!(
        card4.verdicts[0].by,
        Actor::Session {
            session_id: "s-vera-1".to_string(),
            persona_id: "vera".to_string()
        }
    );
    let card6 = cards.iter().find(|c| c.id == "card-6").unwrap();
    assert_eq!(card6.evidence[0].added_by, Actor::Human);

    let tasks: Vec<BackgroundTask> = read_example("background-tasks.json");
    assert_eq!(
        tasks.iter().map(|t| t.ended_at).collect::<Vec<_>>(),
        vec![None, Some(1763999300000), Some(1763998600000)]
    );

    let term: TerminalInfo = read_example("terminal-open.json");
    assert!(term.backlog.contains(''));

    let evals: Vec<EvalResult> = read_example("evals.json");
    assert_eq!(evals.len(), 2);
    assert_eq!(evals[0].winner, "soul-breve");

    let routines: Vec<Routine> = read_example("routines.json");
    assert_eq!(
        routines
            .iter()
            .map(|r| r.schedule.clone())
            .collect::<Vec<_>>(),
        vec![
            RoutineSchedule::Daily { hour: 9, minute: 0 },
            RoutineSchedule::Weekly {
                day_of_week: 1,
                hour: 10,
                minute: 30
            },
            RoutineSchedule::Interval { every_minutes: 60 },
            RoutineSchedule::Cron { expr: "30 8 * * 1-5".into() },
        ]
    );

    let proposals: Vec<MemoryProposal> = read_example("memory-proposals.json");
    assert_eq!(
        proposals.iter().map(|p| p.status).collect::<Vec<_>>(),
        vec![
            MemoryProposalStatus::Pending,
            MemoryProposalStatus::Approved
        ]
    );

    let plans: Vec<PlanReview> = read_example("plan-reviews.json");
    assert_eq!(plans.iter().map(|p| p.status).collect::<Vec<_>>(), vec![PlanStatus::Pending, PlanStatus::Approved]);
    assert_eq!(plans[0].unsent_comments(), 1);
    assert_eq!(plans[1].versions[1].author, PlanAuthor::User);
    let version: PlanVersion = read_example("plan-version.json");
    assert!(version.text.contains("```bash"));
    let question_sets: Vec<super::questions::QuestionSet> = read_example("question-sets.json");
    assert_eq!(question_sets.iter().map(|s| s.questions.len()).collect::<Vec<_>>(), vec![8, 1]);
    assert_eq!(question_sets[1].answers.as_ref().unwrap()["q1"].note, "Con enlaces a los archivos");

    let events: Vec<SessionEventEnvelope> = read_example("session-events.json");
    let kinds: HashSet<&'static str> = events
        .iter()
        .map(|e| match e.event {
            SessionEvent::UserMessage { .. } => "user_message",
            SessionEvent::TextDelta { .. } => "text_delta",
            SessionEvent::Text { .. } => "text",
            SessionEvent::ToolUse { .. } => "tool_use",
            SessionEvent::ToolResult { .. } => "tool_result",
            SessionEvent::TurnEnd { .. } => "turn_end",
            SessionEvent::RuntimeError { .. } => "runtime_error",
        })
        .collect();
    assert_eq!(kinds.len(), 7);

    // docs/features/mensajes-del-sistema.md: `from` ausente = tuyo; agente o aviso de Potion.
    let system: Vec<SessionEventEnvelope> = read_example("system-messages.json");
    let froms: Vec<Option<MessageFrom>> = system
        .iter()
        .filter_map(|e| match &e.event {
            SessionEvent::UserMessage { from, .. } => Some(from.clone()),
            _ => None,
        })
        .collect();
    let potion = |t: &str| Some(MessageFrom::Potion { topic: t.into() });
    assert_eq!(
        froms,
        vec![
            None,
            potion("child_turn"),
            Some(MessageFrom::Agent { session_id: "s-ada-1".into(), persona_id: "ada".into() }),
            potion("gate"),
            potion("verdict"),
            potion("review"),
        ]
    );
    let unknown: SessionEvent = serde_json::from_str(r#"{"kind":"user_message","text":"x","mode":"queue","from":{"kind":"robot"}}"#).unwrap();
    assert!(matches!(unknown, SessionEvent::UserMessage { from: Some(MessageFrom::Unknown), .. }));
}

#[test]
fn encodes_critical_requests_and_decodes_hub_envelopes() {
    let hello = encode_client_request(
        "hello",
        "a1",
        &HelloPayload {
            token: "sec".to_string(),
            last_seq: Some(41),
        },
    )
    .unwrap();
    let v: serde_json::Value = serde_json::from_str(&hello).unwrap();
    assert_eq!(v["type"], "hello");
    assert_eq!(v["id"], "a1");
    assert_eq!(v["payload"]["token"], "sec");
    assert_eq!(v["payload"]["lastSeq"], 41);

    let presence = encode_client_request(
        "client.presence",
        "a2",
        &PresencePayload { foreground: false },
    )
    .unwrap();
    let pv: serde_json::Value = serde_json::from_str(&presence).unwrap();
    assert_eq!(pv["payload"]["foreground"], false);

    let cfg = session_configure_payload(
        "s1",
        &SessionSettings {
            model: "sonnet".to_string(),
            effort: None,
            permission_mode: PermissionMode::Auto,
        },
    );
    assert!(cfg.get("effort").is_some());
    assert!(cfg["effort"].is_null());
    assert_eq!(cfg["permissionMode"], "auto");

    let welcome = decode_hub_message(
        r#"{"type":"welcome","ts":1,"payload":{"hubVersion":"0.26.0","potionVersion":"0.1.0","lastSeq":5}}"#,
    )
    .unwrap();
    assert!(matches!(
        welcome,
        HubMessage::Welcome {
            last_seq: 5,
            ref potion_version,
            ..
        } if potion_version.as_deref() == Some("0.1.0")
    ));

    let wt_changes: WorkspaceChanges = serde_json::from_str(
        r#"{"projectDir":"/repo-wt","isGit":true,"branch":"potion/c1","worktree":true,"files":[]}"#,
    )
    .unwrap();
    assert_eq!(wt_changes.worktree, Some(true));

    // Loose session protocol fixtures (0.28.0).
    let runtimes: Vec<LooseRuntimeInfo> = read_example("loose-runtimes.json");
    assert_eq!(runtimes.len(), 3);
    assert_eq!(runtimes[0].runtime, LooseRuntime::Claude);
    assert!(runtimes[0].can_fork);
    assert!(!runtimes[2].can_fork);
    assert!(!runtimes[1].searched.is_empty());

    let loose_sessions: Vec<LooseSession> = read_example("loose-sessions.json");
    assert_eq!(loose_sessions.len(), 3);
    assert_eq!(loose_sessions[0].id, "cc-9f8e7d6c");
    assert_eq!(loose_sessions[2].in_use, Some(true));

    let loose_history: LooseHistory = read_example("loose-history.json");
    assert_eq!(loose_history.messages.len(), 2);
    assert_eq!(loose_history.messages[0].role, LooseMessageRole::User);
    assert_eq!(loose_history.messages[1].role, LooseMessageRole::Assistant);

    let loose_summary: SessionSummary = serde_json::from_str(
        r#"{"id":"s-l1","personaId":"loose-claude","kind":"loose","runtime":"claude","projectDir":"/repo","title":"Copy of Fix OAuth","state":"idle","parentSessionId":null,"model":"default","permissionMode":"default","createdAt":1,"updatedAt":2}"#,
    )
    .unwrap();
    assert_eq!(loose_summary.kind, Some(SessionKind::Loose));
    assert!(loose_summary.is_loose());
    assert_eq!(loose_summary.loose_runtime(), Some(LooseRuntime::Claude));

    // Goal-driven debates protocol fixtures (0.31.0).
    let debates: Vec<Debate> = read_example("debates.json");
    assert_eq!(debates.len(), 4);
    assert!(matches!(debates[0].goal, StoredDebateGoal::Choose { ref options, .. } if options.len() == 3));
    assert!(matches!(
        debates[0].outcome.as_ref().and_then(|o| o.draft.as_ref()),
        Some(DebateOutcomeDraft::Choose(d)) if d.winner == 0 && d.reasons.len() == 2 && d.rejected.len() == 2
    ));
    assert!(matches!(debates[1].goal, StoredDebateGoal::Decision { .. }));
    assert!(matches!(
        debates[1].outcome.as_ref().and_then(|o| o.draft.as_ref()),
        Some(DebateOutcomeDraft::Decision(d)) if d.consequences.len() == 2
    ));
    assert!(matches!(debates[2].goal, StoredDebateGoal::Cards { .. }));
    assert!(matches!(
        debates[2].outcome.as_ref().and_then(|o| o.draft.as_ref()),
        Some(DebateOutcomeDraft::Cards(d)) if d.cards.len() == 2
    ));
    assert!(matches!(debates[3].goal, StoredDebateGoal::Risks { .. }));
    assert!(matches!(
        debates[3].outcome.as_ref().and_then(|o| o.draft.as_ref()),
        Some(DebateOutcomeDraft::Risks(d)) if d.items.len() == 2 && d.items[1].severity == RiskSeverity::High && d.open_questions.len() == 1
    ));
    assert!(debates.iter().all(|d| d.outcome.as_ref().is_some_and(|o| o.status == DebateOutcomeStatus::Proposed)));

    let applied_path: DebateOutcomeApplied = serde_json::from_str(r#"{"path":"docs/decisions/0002-foo.md"}"#).unwrap();
    assert_eq!(applied_path, DebateOutcomeApplied::Path { path: "docs/decisions/0002-foo.md".into() });
    let applied_cards: DebateOutcomeApplied = serde_json::from_str(r#"{"cardIds":["c1","c2"]}"#).unwrap();
    assert_eq!(applied_cards, DebateOutcomeApplied::CardIds { card_ids: vec!["c1".into(), "c2".into()] });
    let applied_saved: DebateOutcomeApplied = serde_json::from_str(r#"{"saved":true}"#).unwrap();
    assert_eq!(applied_saved, DebateOutcomeApplied::Saved { saved: true });
}

#[test]
fn decodes_the_session_connectors_event() {
    let payload: serde_json::Value = read_example("session-connectors.json");
    let text = serde_json::json!({ "type": "session.connectors", "ts": 1, "payload": payload }).to_string();
    let HubMessage::SessionConnectors(s) = decode_hub_message(&text).unwrap() else { panic!("not session.connectors") };
    assert_eq!(s.session_id, "ses_kai_readme");
    assert_eq!(s.connectors.len(), 5);
    assert_eq!(s.connectors[3].status, "needs-auth");
    assert_eq!(s.connectors[0].source.as_deref(), Some("sdk"));
}
