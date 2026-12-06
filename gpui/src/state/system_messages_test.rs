use super::system_messages::{notice_parts, split_verdict, topic_label, VerdictKind};

#[test]
fn topic_labels_fall_back_to_potion() {
    assert_eq!(topic_label("child_turn"), "Agent update");
    assert_eq!(topic_label("verdict"), "Review verdict");
    assert_eq!(topic_label("from_the_future"), "Potion");
}

#[test]
fn notice_parts_strip_the_prefix_and_split_the_first_line() {
    let (first, rest) = notice_parts("[potion] «Kai» finished a turn: success.\nHecho.\n");
    assert_eq!((first, rest), ("«Kai» finished a turn: success.", "Hecho."));
    assert_eq!(notice_parts("Una sola línea"), ("Una sola línea", ""));
}

#[test]
fn verdict_at_the_end_is_split_from_the_text() {
    let text = "El diff hace lo pedido salvo un caso.\n\n{\"verdict\":\"FAIL\",\"reason\":\"El botón no se desactiva.\",\"evidenceIds\":[]}";
    let (before, v) = split_verdict(text).unwrap();
    assert_eq!(before, "El diff hace lo pedido salvo un caso.");
    assert_eq!(v.kind, VerdictKind::Fail);
    assert_eq!(v.reason, "El botón no se desactiva.");
}

#[test]
fn verdict_in_a_json_fence_with_trailing_spaces() {
    let text = "Todo bien.\n```json\n{\"verdict\":\"PASS\",\"reason\":\"ok\",\"extra\":{\"a\":1}}\n```\n  ";
    let (before, v) = split_verdict(text).unwrap();
    assert_eq!((before.as_str(), v.kind), ("Todo bien.", VerdictKind::Pass));
}

#[test]
fn verdict_alone_leaves_no_text() {
    let (before, v) = split_verdict("{\"verdict\":\"BLOCKED\"}").unwrap();
    assert_eq!((before.as_str(), v.kind, v.reason.as_str()), ("", VerdictKind::Blocked, ""));
}

#[test]
fn non_verdicts_are_left_alone() {
    assert!(split_verdict("Sin JSON").is_none());
    assert!(split_verdict("{\"verdict\":\"MAYBE\"}").is_none());
    assert!(split_verdict("{\"other\":1}").is_none());
    assert!(split_verdict("{\"verdict\":\"PASS\"} y luego texto").is_none());
    assert!(split_verdict("roto {\"verdict\":\"PASS\"").is_none());
}
