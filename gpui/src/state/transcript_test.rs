use super::transcript::{Transcript, TranscriptItem};
use crate::protocol::models::Usage;
use crate::protocol::session::{SessionEvent, SessionEventEnvelope, TurnOutcome, UserMessageMode};

fn env(seq: Option<i64>, ts: i64, event: SessionEvent) -> SessionEventEnvelope {
    SessionEventEnvelope {
        seq,
        session_id: "s1".to_string(),
        ts,
        event,
    }
}

#[test]
fn folds_streaming_deltas_final_text_tools_and_dedups_seq() {
    let mut t = Transcript::default();
    t.reduce(&env(
        Some(1),
        10,
        SessionEvent::UserMessage {
            text: "hola".into(),
            mode: UserMessageMode::Steer,
            from: None,
        },
    ));
    t.reduce(&env(
        None,
        11,
        SessionEvent::TextDelta {
            message_id: "m1".into(),
            delta: "parcial ".into(),
        },
    ));
    t.reduce(&env(
        None,
        12,
        SessionEvent::TextDelta {
            message_id: "m1".into(),
            delta: "mas".into(),
        },
    ));
    assert!(matches!(
        &t.items[1],
        TranscriptItem::Agent { text, streaming: true, .. } if text == "parcial mas"
    ));

    // Duplicate seq <= last_seq is ignored
    assert!(!t.reduce(&env(
        Some(1),
        13,
        SessionEvent::UserMessage {
            text: "dup".into(),
            mode: UserMessageMode::Steer,
            from: None,
        },
    )));

    t.reduce(&env(
        Some(2),
        14,
        SessionEvent::Text {
            message_id: "m1".into(),
            text: "completo".into(),
        },
    ));
    assert!(matches!(
        &t.items[1],
        TranscriptItem::Agent { text, streaming: false, .. } if text == "completo"
    ));

    t.reduce(&env(
        Some(3),
        15,
        SessionEvent::ToolUse {
            tool_use_id: "t1".into(),
            name: "Bash".into(),
            summary: "cargo test".into(),
            input: None,
        },
    ));
    t.reduce(&env(
        Some(4),
        16,
        SessionEvent::ToolResult {
            tool_use_id: "t1".into(),
            is_error: false,
            summary: "ok".into(),
            output: Some("all passed".into()),
        },
    ));
    assert!(matches!(
        &t.items[2],
        TranscriptItem::Tool { result: Some(r), is_error: false, .. } if r == "ok"
    ));

    t.reduce(&env(
        Some(5),
        17,
        SessionEvent::TurnEnd {
            outcome: TurnOutcome::Success,
            num_turns: 2,
            cost_usd: 0.02,
            usage: Usage {
                input_tokens: 1000,
                output_tokens: 200,
                cache_read_tokens: 4000,
                cache_creation_tokens: 1000,
            },
        },
    ));
    assert_eq!(t.context_tokens(), 3000);
}

#[test]
fn final_text_with_new_id_replaces_active_streaming_message() {
    let mut t = Transcript::default();
    t.reduce(&env(
        None,
        10,
        SessionEvent::TextDelta {
            message_id: "tmp-1".into(),
            delta: "escribiendo...".into(),
        },
    ));
    t.reduce(&env(
        Some(10),
        11,
        SessionEvent::Text {
            message_id: "final-2".into(),
            text: "cerrado".into(),
        },
    ));
    assert_eq!(t.items.len(), 1);
    assert!(matches!(
        &t.items[0],
        TranscriptItem::Agent { message_id, text, streaming: false, .. }
            if message_id == "final-2" && text == "cerrado"
    ));
}
