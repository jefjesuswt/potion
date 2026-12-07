use super::tool_groups::{group_tools, tool_group_key, GroupedItem};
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

fn tool(id: &str, name: &str, done: bool, error: bool) -> TranscriptItem {
    TranscriptItem::Tool {
        tool_use_id: id.into(),
        name: name.into(),
        summary: format!("{name} {id}"),
        result: done.then(|| "ok".into()),
        is_error: error,
        ts: 0,
        output: done.then(|| format!("out {id}")),
    }
}

fn agent() -> TranscriptItem {
    TranscriptItem::Agent { message_id: "m1".into(), text: "mirando…".into(), streaming: false, ts: 0 }
}

/// Espejo de `ToolGroupsTest.kt`.
#[test]
fn tres_bash_seguidos_son_un_grupo() {
    let items = vec![tool("t1", "Bash", true, false), tool("t2", "Bash", true, false), tool("t3", "Bash", true, false)];
    let grouped = group_tools(&items, tool_group_key);
    assert_eq!(grouped.len(), 1);
    match &grouped[0] {
        GroupedItem::Group(g) => {
            assert_eq!(g.name, "Bash");
            assert_eq!(g.tool_ids(), vec!["t1", "t2", "t3"]);
        }
        GroupedItem::Single(_) => panic!("esperaba un grupo"),
    }
}

#[test]
fn cambio_de_tipo_empieza_otro_grupo() {
    let items = vec![tool("t1", "Bash", true, false), tool("t2", "Bash", true, false), tool("t3", "Edit", true, false)];
    let grouped = group_tools(&items, tool_group_key);
    assert_eq!(grouped.len(), 2);
    match &grouped[0] {
        GroupedItem::Group(g) => assert_eq!(g.tool_ids(), vec!["t1", "t2"]),
        _ => panic!("esperaba grupo Bash"),
    }
    assert!(matches!(&grouped[1], GroupedItem::Single(TranscriptItem::Tool { tool_use_id, .. }) if tool_use_id == "t3"));
}

#[test]
fn el_texto_del_agente_corta_el_grupo() {
    let items = vec![tool("t1", "Bash", true, false), agent(), tool("t2", "Bash", true, false)];
    let grouped = group_tools(&items, tool_group_key);
    assert_eq!(grouped.len(), 3);
    assert!(grouped.iter().all(|g| matches!(g, GroupedItem::Single(_))));
}

#[test]
fn ultima_sin_salida_es_grupo_en_curso() {
    let items = vec![tool("t1", "Bash", true, false), tool("t2", "Bash", false, false)];
    let grouped = group_tools(&items, tool_group_key);
    match &grouped[0] {
        GroupedItem::Group(g) => assert!(g.running(), "el grupo con la última sin resultado está en curso"),
        _ => panic!("esperaba grupo en curso"),
    }
}

#[test]
fn error_marca_el_grupo() {
    let items = vec![tool("t1", "Bash", true, false), tool("t2", "Bash", true, true)];
    let grouped = group_tools(&items, tool_group_key);
    match &grouped[0] {
        GroupedItem::Group(g) => assert!(g.has_error()),
        _ => panic!("esperaba grupo con error"),
    }
}

/// Espejo de `elTipoMapea…` en `ToolGroupsTest.kt`.
#[test]
fn el_tipo_mapea_a_bash_edit_read_search_mcp_agent_y_generico() {
    use super::tool_groups::kind_of;
    use super::tool_groups::ToolKind;
    assert_eq!(kind_of("Bash"), ToolKind::Bash);
    assert_eq!(kind_of("Edit"), ToolKind::Edit);
    assert_eq!(kind_of("Write"), ToolKind::Edit);
    assert_eq!(kind_of("MultiEdit"), ToolKind::Edit);
    assert_eq!(kind_of("NotebookEdit"), ToolKind::Edit);
    assert_eq!(kind_of("Read"), ToolKind::Read);
    assert_eq!(kind_of("Grep"), ToolKind::Search);
    assert_eq!(kind_of("Glob"), ToolKind::Search);
    assert_eq!(kind_of("mcp__potion__board_get"), ToolKind::Mcp);
    assert_eq!(kind_of("mcp__otro__algo"), ToolKind::Mcp);
    assert_eq!(kind_of("Task"), ToolKind::Agent);
    assert_eq!(kind_of("WebFetch"), ToolKind::Other);
}

/// Espejo de `elResumenLegible…` en `ToolGroupsTest.kt`.
#[test]
fn el_resumen_legible_no_muestra_json_crudo() {
    use super::tool_groups::readable_summary;
    assert_eq!(readable_summary("Bash · ls"), "Bash · ls");
    assert_eq!(
        readable_summary("{\"projectDir\": \"/tmp/p\", \"limit\": 5}"),
        "projectDir: /tmp/p, limit: 5"
    );
    assert_eq!(readable_summary("{}"), "…");
}

/// El hub trunca los resúmenes largos (`{"pro…`): nunca sale JSON crudo,
/// y los pares completos se siguen enseñando.
#[test]
fn el_resumen_truncado_ensena_lo_que_cupo() {
    use super::tool_groups::readable_summary;
    assert_eq!(readable_summary("{\"pro"), "…");
    assert_eq!(
        readable_summary("{\"projectDir\": \"/tmp/p\", \"lim"),
        "projectDir: /tmp/p"
    );
}
