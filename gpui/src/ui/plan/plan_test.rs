//! Plan document, chat card and plan state (docs/features/plan-review.md).
use super::card::render_plan_card;
use super::document::render_plan_document;
use super::{PlanHost, PlanInputs};
use crate::protocol::plan::{PlanAuthor, PlanComment, PlanReview, PlanStatus, PlanVersionMeta};
use crate::state::plan_state::{PlanMode, PlanState};
use gpui_kit::test::TestWindowExt;
use gpui_kit::{AppContext, Context, IntoElement, Render, TestAppContext, Window, WindowOptions};

const V1: &str = "# Add a README\n\n1. Write the intro.\n\n2. List the commands.";
const V2: &str = "# Add a README\n\n1. Write the intro with the purpose.\n\n2. List the commands.\n\n3. Add a license.";

fn review(status: PlanStatus, awaiting: bool) -> PlanReview {
    let v = |version| PlanVersionMeta { version, author: PlanAuthor::Agent, created_at: 1, path: None };
    PlanReview {
        id: "plan-1".into(),
        session_id: "s-1".into(),
        persona_id: "kai".into(),
        project_dir: "/p".into(),
        title: "Add a README".into(),
        status,
        awaiting,
        versions: vec![v(1), v(2)],
        comments: vec![
            PlanComment { id: "c-1".into(), version: 1, block: 1, quote: "1. Write the intro.".into(), text: "Say what it is for".into(), created_at: 1, sent: true },
            PlanComment { id: "c-2".into(), version: 2, block: 3, quote: "3. Add a license.".into(), text: "We use MIT".into(), created_at: 2, sent: false },
        ],
        created_at: 1,
        updated_at: 2,
    }
}

fn plans_with(r: PlanReview) -> PlanState {
    let mut plans = PlanState::default();
    plans.upsert(r);
    plans.texts.insert(("plan-1".into(), 1), V1.into());
    plans.texts.insert(("plan-1".into(), 2), V2.into());
    plans.open_plan("plan-1");
    plans
}

struct Harness {
    plans: PlanState,
    inputs: PlanInputs,
    calls: Vec<String>,
    card: bool,
}

impl super::PlanCardHost for Harness {
    fn on_open_plan(&mut self, id: String, _: &mut Context<Self>) { self.calls.push(format!("open {id}")); }
}

impl PlanHost for Harness {
    fn plan_inputs(&self) -> &PlanInputs { &self.inputs }
    fn on_close_plan(&mut self, _: &mut Context<Self>) { self.calls.push("close".into()); }
    fn on_show_plan_version(&mut self, v: u32, cx: &mut Context<Self>) {
        self.plans.open.as_mut().unwrap().shown = v;
        cx.notify();
    }
    fn on_set_plan_mode(&mut self, mode: PlanMode, _: &mut Window, cx: &mut Context<Self>) {
        self.plans.open.as_mut().unwrap().mode = mode;
        cx.notify();
    }
    fn on_start_plan_comment(&mut self, block: Option<usize>, _: &mut Window, cx: &mut Context<Self>) {
        self.plans.open.as_mut().unwrap().commenting = block;
        cx.notify();
    }
    fn on_send_plan_comment(&mut self, _: &mut Window, _: &mut Context<Self>) { self.calls.push("comment".into()); }
    fn on_delete_plan_comment(&mut self, id: String, _: &mut Context<Self>) { self.calls.push(format!("delete {id}")); }
    fn on_save_plan_edit(&mut self, _: &mut Window, _: &mut Context<Self>) { self.calls.push("save".into()); }
    fn on_approve_plan(&mut self, _: &mut Context<Self>) { self.calls.push("approve".into()); }
    fn on_request_plan_changes(&mut self, _: &mut Context<Self>) { self.calls.push("changes".into()); }
}

impl Render for Harness {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        if self.card {
            let r = self.plans.reviews[0].clone();
            return render_plan_card(&r, false, cx).into_any_element();
        }
        render_plan_document(self, &self.plans, false, cx)
    }
}

fn open(cx: &mut TestAppContext, plans: PlanState, card: bool) -> (gpui_kit::AnyWindowHandle, gpui_kit::Entity<Harness>) {
    cx.update(gpui_kit::init);
    cx.update(|cx| {
        gpui_kit::open_window(WindowOptions::default(), cx, move |window, cx| {
            cx.new(|cx| Harness { plans, inputs: PlanInputs::new(window, cx), calls: vec![], card })
        })
        .unwrap()
    })
}

fn texts(win: &mut Window, cx: &mut gpui_kit::App) -> Vec<String> {
    win.render_frame(cx);
    gpui_kit::base::test_support::texts(win).into_iter().filter(|t| t.visible()).map(|t| t.text().to_string()).collect()
}

#[gpui_kit::test]
fn document_shows_versions_threads_and_decision_buttons(cx: &mut TestAppContext) {
    let (w, view) = open(cx, plans_with(review(PlanStatus::Pending, true)), false);
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == "Waiting for your review"), "{t:?}");
        assert!(t.iter().any(|s| s == "We use MIT"), "the v2 comment sits under its block: {t:?}");
        assert!(t.iter().any(|s| s == "Say what it is for"), "v1 comments show under From v1: {t:?}");
        assert!(t.iter().any(|s| s == "Write the intro with the purpose."), "blocks render as markdown: {t:?}");
        for id in ["plan_version_1", "plan_version_2", "plan_request_changes", "plan_compare", "plan_edit", "plan_approve", "plan_comment_btn_1", "plan_comment_add_3", "plan_comment_delete_c-2"] {
            assert!(win.try_find(id).is_some(), "missing {id}");
        }
        assert!(win.try_find("plan_comment_delete_c-1").is_none(), "sent comments can't be deleted");
        assert!(win.try_find("plan_comment_btn_3").is_none(), "a commented block offers Add comment, not the hover button");
        assert!(!win.find("plan_comment_btn_1").visible(), "Comment only shows on hover");
    })
    .unwrap();
    // Hover is checked in the real app (docs/evidence/plan-review); here the action is called directly.
    let v2 = view.clone();
    cx.update_window(w, |_, win, cx| v2.update(cx, |v, cx| v.on_start_plan_comment(Some(1), win, cx))).unwrap();
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
    })
    .unwrap();
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("plan_comment_send").is_some());
        win.click("plan_approve", cx);
        win.click("plan_request_changes", cx);
    })
    .unwrap();
    view.read_with(cx, |v, _| assert_eq!(v.calls, vec!["approve", "changes"]));
}

#[gpui_kit::test]
fn compare_shows_what_changed_since_the_previous_version(cx: &mut TestAppContext) {
    let (w, _) = open(cx, plans_with(review(PlanStatus::Pending, true)), false);
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        win.click("plan_compare", cx);
    })
    .unwrap();
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == "v1 → v2: 3 lines added, 1 removed"), "{t:?}");
        assert!(t.iter().any(|s| s == "Say what it is for"), "{t:?}");
    })
    .unwrap();
}

#[gpui_kit::test]
fn expired_plan_shows_its_status_and_the_hub_error(cx: &mut TestAppContext) {
    let mut plans = plans_with(review(PlanStatus::Expired, false));
    plans.error = Some("not_pending: The agent is no longer waiting for this plan.".into());
    let (w, _) = open(cx, plans, false);
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == "Expired"), "{t:?}");
        assert!(t.iter().any(|s| s.starts_with("not_pending")), "{t:?}");
    })
    .unwrap();
}

#[gpui_kit::test]
fn chat_card_opens_the_document(cx: &mut TestAppContext) {
    let (w, view) = open(cx, plans_with(review(PlanStatus::Pending, true)), true);
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == "Plan ready for review"), "{t:?}");
        win.click("plan_open_plan-1", cx);
    })
    .unwrap();
    view.read_with(cx, |v, _| assert_eq!(v.calls, vec!["open plan-1"]));
}

#[test]
fn a_new_version_moves_the_open_document_to_it_and_needs_its_text() {
    let mut plans = plans_with(review(PlanStatus::ChangesRequested, false));
    plans.open.as_mut().unwrap().shown = 1;
    plans.open.as_mut().unwrap().mode = PlanMode::Compare;
    let mut next = review(PlanStatus::Pending, true);
    next.versions.push(PlanVersionMeta { version: 3, author: PlanAuthor::Agent, created_at: 3, path: None });
    plans.upsert(next);
    let doc = plans.open.clone().unwrap();
    assert_eq!((doc.shown, doc.mode), (3, PlanMode::Read));
    assert_eq!(plans.previous_version(), Some(2));
    assert_eq!(plans.missing_texts(), vec![("plan-1".to_string(), 3)]);
    assert!(plans.for_session("s-1").unwrap().awaiting);
}

/// #53: el resumen del diff usa singular con una línea.
#[test]
fn diff_summary_uses_singular_for_one_line() {
    use crate::ui::plan::body::diff_summary;
    assert_eq!(diff_summary(1, 2, 1, 1), "v1 → v2: 1 line added, 1 removed");
    assert_eq!(diff_summary(2, 3, 3, 0), "v2 → v3: 3 lines added, 0 removed");
}
