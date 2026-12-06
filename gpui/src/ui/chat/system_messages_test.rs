//! Estados de docs/features/mensajes-del-sistema.md con protocol/examples/system-messages.json.
use super::send_modes_test::{open, texts};
use crate::protocol::models::SessionState;
use crate::protocol::persona::PersonaSummary;
use crate::protocol::session::SessionEventEnvelope;
use crate::state::transcript::Transcript;
use gpui_kit::test::TestWindowExt;
use gpui_kit::{AnyWindowHandle, AppContext, Entity, TestAppContext};

fn open_session(cx: &mut TestAppContext, session_id: &str) -> (AnyWindowHandle, Entity<super::send_modes_test::ChatHarness>) {
    let events: Vec<SessionEventEnvelope> = serde_json::from_str(include_str!("../../../../protocol/examples/system-messages.json")).unwrap();
    let personas: Vec<PersonaSummary> = serde_json::from_str(include_str!("../../../../protocol/examples/personas.json")).unwrap();
    let mut t = Transcript::default();
    t.reduce_all(&events.into_iter().filter(|e| e.session_id == session_id).collect::<Vec<_>>());
    let (w, view) = open(cx, SessionState::Idle, t.items);
    view.update(cx, |v, _| v.personas = personas);
    (w, view)
}

fn has(t: &[String], needle: &str) -> bool {
    t.iter().any(|s| s.contains(needle))
}

#[gpui_kit::test]
fn potion_notice_is_collapsed_and_toggles_on_click(cx: &mut TestAppContext) {
    let (w, _) = open_session(cx, "s-ada-1");
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(has(&t, "Haz la pantalla de login y que Vera la verifique"), "{t:?}");
        assert!(has(&t, "Agent update"), "{t:?}");
        assert!(has(&t, "«Kai · pantalla de login» (s-kai-1) finished a turn: success."), "{t:?}");
        assert!(!has(&t, "[potion]"), "{t:?}");
        assert!(!has(&t, "Hecho."), "collapsed by default: {t:?}");

        win.click(("potion_notice", 1usize), cx);
        assert!(has(&texts(win, cx), "Hecho. Formulario con el TextField compartido"));
        win.click(("potion_notice", 1usize), cx);
        assert!(!has(&texts(win, cx), "Hecho."));
    })
    .unwrap();
}

#[gpui_kit::test]
fn agent_message_and_two_notices(cx: &mut TestAppContext) {
    let (w, _) = open_session(cx, "s-kai-1");
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(win.try_find(("agent_message", 0usize)).is_some());
        assert!(t.iter().any(|s| s == "Ada"), "{t:?}");
        assert!(has(&t, "Implementa la tarjeta card-3"), "{t:?}");
        assert!(win.try_find(("potion_notice", 1usize)).is_some() && win.try_find(("potion_notice", 2usize)).is_some());
        assert!(has(&t, "Gate") && has(&t, "The gate \"test\" failed when card card-3"), "{t:?}");
        assert!(has(&t, "Review verdict") && has(&t, "Card card-3 «Pantalla de login» was rejected (FAIL)"), "{t:?}");
    })
    .unwrap();
}

#[gpui_kit::test]
fn verdict_json_becomes_a_card(cx: &mut TestAppContext) {
    let (w, _) = open_session(cx, "s-vera-1");
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(has(&t, "Review request"), "{t:?}");
        assert!(has(&t, "El diff hace lo pedido salvo un caso"), "{t:?}");
        assert!(!has(&t, "\"verdict\""), "the JSON must be gone: {t:?}");
        assert!(win.try_find(("verdict_card", 1usize)).is_some());
        assert!(t.iter().any(|s| s == "FAIL"), "{t:?}");
        assert!(has(&t, "El botón de entrar no se desactiva con el formulario vacío."), "{t:?}");
    })
    .unwrap();
}
