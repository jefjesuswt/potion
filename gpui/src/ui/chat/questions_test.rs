//! States of docs/features/clarify.md on the real card, with the shared fixture.
use super::question_inputs::QuestionInputs;
use super::questions::{question_card, QuestionsHost};
use crate::protocol::questions::{QuestionAnswer, QuestionSet};
use crate::state::questions_state::QuestionsState;
use gpui_kit::test::TestWindowExt;
use gpui_kit::{div, point, px, size, AppContext, Bounds, Context, IntoElement, ParentElement, Render, TestAppContext, Window, WindowBounds, WindowOptions};
use std::collections::BTreeMap;

fn fixture() -> Vec<QuestionSet> {
    let path = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../protocol/examples/question-sets.json");
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}

struct Harness {
    state: QuestionsState,
    inputs: QuestionInputs,
    shown: String,
    sent: Option<BTreeMap<String, QuestionAnswer>>,
}

impl QuestionsHost for Harness {
    fn on_pick_question_option(&mut self, set_id: String, question_id: String, option_id: String, cx: &mut Context<Self>) {
        let q = self.state.get(&set_id).unwrap().questions.iter().find(|q| q.id == question_id).unwrap().clone();
        self.state.toggle(&set_id, &q, &option_id);
        cx.notify();
    }
    fn on_submit_questions(&mut self, set_id: String, _: &mut Window, cx: &mut Context<Self>) {
        let set = self.state.get(&set_id).unwrap();
        self.sent = Some(self.state.answers(set, |q| self.inputs.note_text(&set_id, q, cx)));
    }
    fn on_open_questions(&mut self, _: String, _: &mut Window, _: &mut Context<Self>) {}
}

impl Render for Harness {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        self.inputs.ensure(&self.state, window, cx);
        let set = self.state.get(&self.shown).unwrap();
        div().child(question_card(set, &self.state, &self.inputs, None, false, cx))
    }
}

fn open(cx: &mut TestAppContext, shown: &str) -> (gpui_kit::AnyWindowHandle, gpui_kit::Entity<Harness>) {
    cx.update(gpui_kit::init);
    let mut state = QuestionsState::default();
    state.merge(fixture());
    let shown = shown.to_string();
    cx.update(|cx| {
        // Tall enough for the whole 8-question card (in the app it scrolls with the chat).
        let bounds = Bounds::new(point(px(0.0), px(0.0)), size(px(900.0), px(4000.0)));
        let options = WindowOptions { window_bounds: Some(WindowBounds::Windowed(bounds)), ..Default::default() };
        gpui_kit::open_window(options, cx, move |_, cx| {
            cx.new(|_| Harness { state, inputs: QuestionInputs::default(), shown, sent: None })
        })
        .unwrap()
    })
}

fn texts(win: &mut Window, cx: &mut gpui_kit::App) -> Vec<String> {
    win.render_frame(cx);
    gpui_kit::base::test_support::texts(win).into_iter().filter(|t| t.visible()).map(|t| t.text().to_string()).collect()
}

const SET: &str = "qs-clarify-1";
fn opt(q: &str, o: &str) -> String {
    format!("q_{SET}_{q}_{o}")
}

#[gpui_kit::test]
fn pending_set_shows_groups_recommended_other_and_decided(cx: &mut TestAppContext) {
    let (w, _) = open(cx, SET);
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        for expected in ["Clarify: notificaciones push", "Waiting for your answer", "A. ALCANCE", "B. DISEÑO", "Recommended", "Decided", "7 questions"] {
            assert!(t.iter().any(|s| s == expected), "missing {expected:?} in {t:?}");
        }
        assert!(t.iter().any(|s| s.starts_with("★ ¿Las notificaciones")), "key question has its star");
        // The card id scopes its controls (plain divs are not listed on their own).
        assert!(win.within(format!("questions_card_{SET}")).try_find(format!("questions_submit_{SET}")).is_some());
        // Recommended comes marked; every question with options ends in "Other"; open and decided ones have no options.
        assert_eq!(win.find(opt("Q1", "a")).checked(), Some(true));
        assert_eq!(win.find(opt("Q1", "b")).checked(), Some(false));
        assert!(win.try_find(opt("Q1", "other")).is_some());
        assert!(win.try_find(opt("Q3", "other")).is_none());
        assert!(win.try_find(opt("Q7", "other")).is_none());
    })
    .unwrap();
}

#[gpui_kit::test]
fn picking_and_sending_answers_everything_at_once(cx: &mut TestAppContext) {
    let (w, view) = open(cx, SET);
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        win.click(opt("Q1", "b"), cx);
        win.click(opt("Q2", "c"), cx);
        win.render_frame(cx);
        assert_eq!(win.find(opt("Q1", "a")).checked(), Some(false));
        assert_eq!(win.find(opt("Q1", "b")).checked(), Some(true));
        assert_eq!(win.find(opt("Q2", "a")).checked(), Some(true));
        assert_eq!(win.find(opt("Q2", "c")).checked(), Some(true));
    })
    .unwrap();
    cx.update_window(w, |_, window, cx| {
        let note = view.read(cx).inputs.note(SET, "Q3").unwrap().clone();
        note.update(cx, |s, cx| s.set_value("En ~/.potion/ntfy", window, cx));
    })
    .unwrap();
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        win.click(format!("questions_submit_{SET}"), cx);
    })
    .unwrap();
    let sent = view.read_with(cx, |v, _| v.sent.clone()).expect("submitted");
    assert_eq!(sent["Q1"], QuestionAnswer { options: vec!["b".into()], note: String::new() });
    assert_eq!(sent["Q2"].options, vec!["a".to_string(), "c".to_string()]);
    assert_eq!(sent["Q3"], QuestionAnswer { options: vec![], note: "En ~/.potion/ntfy".into() });
    assert_eq!(sent["Q4"].options, vec!["a".to_string()]);
    assert!(!sent.contains_key("Q7"), "decided questions are not sent");
    assert!(!sent.contains_key("Q8"), "an empty open question is not sent");
}

#[gpui_kit::test]
fn answered_set_is_read_only(cx: &mut TestAppContext) {
    let (w, _) = open(cx, "qs-ask-1");
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == "Answered"));
        assert!(t.iter().any(|s| s == "→ Resumen"));
        assert!(t.iter().any(|s| s == "Con enlaces a los archivos"));
        assert!(t.iter().any(|s| s == "Formato"));
        assert!(win.try_find("questions_submit_qs-ask-1").is_none());
        assert!(win.try_find("q_qs-ask-1_q1_a").is_none());
    })
    .unwrap();
}
