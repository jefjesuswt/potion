use super::session_activity::{
    session_activity, ActivityTracker, SessionActivity, WorkKind, DONE_WINDOW_MS,
    WRITING_WINDOW_MS,
};
use crate::protocol::models::{SessionState, Usage};
use crate::protocol::session::{SessionEvent, SessionEventEnvelope, TurnOutcome, UserMessageMode};

fn env(seq: i64, ts: i64, event: SessionEvent) -> SessionEventEnvelope {
    SessionEventEnvelope {
        seq: Some(seq),
        session_id: "s1".into(),
        ts,
        event,
    }
}

fn zero_usage() -> Usage {
    Usage {
        input_tokens: 0,
        output_tokens: 0,
        cache_read_tokens: 0,
        cache_creation_tokens: 0,
    }
}

fn user_msg(seq: i64, ts: i64) -> SessionEventEnvelope {
    env(
        seq,
        ts,
        SessionEvent::UserMessage {
            text: "hi".into(),
            mode: UserMessageMode::Steer,
            from: None,
        },
    )
}

fn delta(seq: i64, ts: i64, text: &str) -> SessionEventEnvelope {
    env(
        seq,
        ts,
        SessionEvent::TextDelta {
            message_id: "m1".into(),
            delta: text.into(),
        },
    )
}

fn text_final(seq: i64, ts: i64, text: &str) -> SessionEventEnvelope {
    env(
        seq,
        ts,
        SessionEvent::Text {
            message_id: "m1".into(),
            text: text.into(),
        },
    )
}

fn tool_use(seq: i64, ts: i64, id: &str, name: &str) -> SessionEventEnvelope {
    env(
        seq,
        ts,
        SessionEvent::ToolUse {
            tool_use_id: id.into(),
            name: name.into(),
            summary: name.into(),
            input: None,
        },
    )
}

fn tool_result(seq: i64, ts: i64, id: &str) -> SessionEventEnvelope {
    env(
        seq,
        ts,
        SessionEvent::ToolResult {
            tool_use_id: id.into(),
            is_error: false,
            summary: "ok".into(),
            output: None,
        },
    )
}

fn turn_end(seq: i64, ts: i64, outcome: TurnOutcome) -> SessionEventEnvelope {
    env(
        seq,
        ts,
        SessionEvent::TurnEnd {
            outcome,
            num_turns: 1,
            cost_usd: 0.01,
            usage: zero_usage(),
        },
    )
}

#[test]
fn full_turn_transitions_through_thinking_writing_tools_done_and_idle() {
    let mut events = vec![user_msg(1, 1_000)];
    // Running right after user message -> Thinking
    assert_eq!(
        session_activity(SessionState::Running, &events, false, 1_200),
        SessionActivity::Thinking
    );

    // Streaming text_delta -> Writing
    events.push(delta(2, 1_500, "Let me check "));
    assert_eq!(
        session_activity(SessionState::Running, &events, false, 1_600),
        SessionActivity::Writing
    );

    // Finalized text stays Writing for < 1.5 s, then returns to Thinking
    events.push(text_final(3, 2_000, "Let me check the file."));
    assert_eq!(
        session_activity(SessionState::Running, &events, false, 2_000 + WRITING_WINDOW_MS - 1),
        SessionActivity::Writing
    );
    assert_eq!(
        session_activity(SessionState::Running, &events, false, 2_000 + WRITING_WINDOW_MS),
        SessionActivity::Thinking
    );

    // Read tool -> Working(Reading)
    events.push(tool_use(4, 3_600, "t1", "Read"));
    assert_eq!(
        session_activity(SessionState::Running, &events, false, 3_700),
        SessionActivity::Working(WorkKind::Reading)
    );

    // Tool result closes Read -> back to Thinking
    events.push(tool_result(5, 4_000, "t1"));
    assert_eq!(
        session_activity(SessionState::Running, &events, false, 4_100),
        SessionActivity::Thinking
    );

    // Edit tool -> Working(Editing)
    events.push(tool_use(6, 4_500, "t2", "Edit"));
    assert_eq!(
        session_activity(SessionState::Running, &events, false, 4_600),
        SessionActivity::Working(WorkKind::Editing)
    );
    events.push(tool_result(7, 5_000, "t2"));
    assert_eq!(
        session_activity(SessionState::Running, &events, false, 5_100),
        SessionActivity::Thinking
    );

    // Bash tool -> Working(Running)
    events.push(tool_use(8, 5_500, "t3", "Bash"));
    assert_eq!(
        session_activity(SessionState::Running, &events, false, 5_600),
        SessionActivity::Working(WorkKind::Running)
    );
    events.push(tool_result(9, 6_000, "t3"));

    // Final reply + turn_end(Success) -> Done briefly, then Idle
    events.push(text_final(10, 6_500, "All done!"));
    events.push(turn_end(11, 7_000, TurnOutcome::Success));
    assert_eq!(
        session_activity(SessionState::Idle, &events, false, 7_000),
        SessionActivity::Done
    );
    assert_eq!(
        session_activity(SessionState::Idle, &events, false, 7_000 + DONE_WINDOW_MS - 1),
        SessionActivity::Done
    );
    assert_eq!(
        session_activity(SessionState::Idle, &events, false, 7_000 + DONE_WINDOW_MS),
        SessionActivity::Idle
    );
}

#[test]
fn classifies_all_contract_tools_and_handles_parallel_tool_calls() {
    for name in ["Read", "Grep", "Glob", "WebFetch", "WebSearch"] {
        assert_eq!(WorkKind::classify(name), WorkKind::Reading, "{name}");
    }
    for name in ["Edit", "Write", "MultiEdit", "NotebookEdit"] {
        assert_eq!(WorkKind::classify(name), WorkKind::Editing, "{name}");
    }
    for name in ["Bash", "Task", "mcp__potion__board_move", "Unknown"] {
        assert_eq!(WorkKind::classify(name), WorkKind::Running, "{name}");
    }

    // Two overlapping tools: closing the first keeps the second active.
    let mut events = vec![
        user_msg(1, 100),
        tool_use(2, 200, "t1", "Grep"),
        tool_use(3, 250, "t2", "Write"),
    ];
    assert_eq!(
        session_activity(SessionState::Running, &events, false, 300),
        SessionActivity::Working(WorkKind::Editing)
    );
    events.push(tool_result(4, 350, "t2"));
    assert_eq!(
        session_activity(SessionState::Running, &events, false, 400),
        SessionActivity::Working(WorkKind::Reading)
    );
    events.push(tool_result(5, 450, "t1"));
    assert_eq!(
        session_activity(SessionState::Running, &events, false, 500),
        SessionActivity::Thinking
    );
}

#[test]
fn permission_question_error_stopped_and_starting_take_precedence() {
    let events = vec![user_msg(1, 100), tool_use(2, 200, "t1", "Bash")];
    assert_eq!(
        session_activity(SessionState::WaitingPermission, &events, false, 300),
        SessionActivity::WaitingPermission
    );
    // Pending question or permission card overrides Running
    assert_eq!(
        session_activity(SessionState::Running, &events, true, 300),
        SessionActivity::WaitingPermission
    );
    assert_eq!(
        session_activity(SessionState::Queued, &[], false, 300),
        SessionActivity::Idle
    );
    assert_eq!(
        session_activity(SessionState::Starting, &[], false, 300),
        SessionActivity::Starting
    );
    assert_eq!(
        session_activity(SessionState::Error, &events, false, 300),
        SessionActivity::Error
    );
    assert_eq!(
        session_activity(SessionState::Stopped, &events, false, 300),
        SessionActivity::Stopped
    );

    // Interrupted / Error turn_end does not trigger Done hop
    let interrupted = vec![user_msg(1, 100), turn_end(2, 200, TurnOutcome::Interrupted)];
    assert_eq!(
        session_activity(SessionState::Idle, &interrupted, false, 250),
        SessionActivity::Idle
    );
}

#[test]
fn incremental_tracker_deduplicates_seq_and_tags_match_contract() {
    let mut t = ActivityTracker::default();
    let e = tool_use(5, 1_000, "t1", "Grep");
    t.apply(e.seq, e.ts, &e.event);
    // Duplicate seq ignored
    t.apply(Some(5), 2_000, &SessionEvent::TurnEnd {
        outcome: TurnOutcome::Success,
        num_turns: 1,
        cost_usd: 0.0,
        usage: zero_usage(),
    });
    let act = t.resolve(SessionState::Running, false, 2_000);
    assert_eq!(act, SessionActivity::Working(WorkKind::Reading));
    assert_eq!(act.tag(), "working:reading");
    assert_eq!(SessionActivity::Thinking.tag(), "thinking");
    assert_eq!(SessionActivity::Writing.tag(), "writing");
    assert_eq!(SessionActivity::Working(WorkKind::Editing).tag(), "working:editing");
    assert_eq!(SessionActivity::Working(WorkKind::Running).tag(), "working:running");
}
