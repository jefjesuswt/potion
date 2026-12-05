//! Plan review as its own GPUI entity: the plans, the open document, its inputs and handlers, talking to
//! the hub through `PlanApi`. The shell shows it in the right panel's Agent tab while a plan is open,
//! forwards `plan.changed`, and opens it from the chat card or the Agent tab (`open`).
use crate::ui::playful::Moment;
use super::document::render_plan_document;
use super::PlanInputs;
use crate::client::plan_api::{Call, PlanApi};
use crate::protocol::plan::{PlanReview, PlanVersionPayload};
use crate::state::plan_state::PlanState;
use gpui_kit::{Context, IntoElement, Render, Window};
use std::rc::Rc;

pub struct PlanView {
    pub(super) api: Rc<dyn PlanApi>,
    pub state: PlanState,
    pub inputs: PlanInputs,
    pub(super) dark: bool,
}

impl PlanView {
    pub fn new(api: Rc<dyn PlanApi>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        Self { api, state: PlanState::default(), inputs: PlanInputs::new(window, cx), dark: true }
    }

    pub fn set_dark(&mut self, dark: bool) {
        self.dark = dark;
    }

    /// Opens a plan's document.
    pub fn open(&mut self, plan_id: &str, cx: &mut Context<Self>) {
        self.state.open_plan(plan_id);
        self.load_missing_texts(cx);
        cx.notify();
    }

    /// Every plan the hub knows (on connect).
    pub fn load(&mut self, cx: &mut Context<Self>) {
        let call = self.api.list();
        cx.spawn(async move |this, cx| {
            if let Ok(list) = call.await {
                let _ = this.update(cx, |v, cx| {
                    v.state.set_all(list);
                    v.load_missing_texts(cx);
                    cx.notify();
                });
            }
        })
        .detach();
    }

    /// `plan.changed` from the hub.
    pub fn apply_changed(&mut self, plan: PlanReview, cx: &mut Context<Self>) {
        self.state.upsert(plan);
        self.load_missing_texts(cx);
        cx.notify();
    }

    /// Texts the open document needs (the shown version and the one before it).
    pub(super) fn load_missing_texts(&self, cx: &mut Context<Self>) {
        for (plan_id, version) in self.state.missing_texts() {
            let call = self.api.version(PlanVersionPayload { plan_id, version });
            cx.spawn(async move |this, cx| {
                if let Ok(v) = call.await {
                    let _ = this.update(cx, |view, cx| {
                        view.state.texts.insert((v.plan_id, v.version), v.text);
                        cx.notify();
                    });
                }
            })
            .detach();
        }
    }

    /// Waits for a plan command: the updated plan replaces the local copy, an error shows on the document.
    pub(super) fn apply_answer(&self, call: Call<PlanReview>, cx: &mut Context<Self>) {
        self.apply_answer_reacting(call, None, cx);
    }

    /// Like [`Self::apply_answer`], with a reaction of the playful mode when the hub says yes.
    pub(super) fn apply_answer_reacting(&self, call: Call<PlanReview>, reaction: Option<Moment>, cx: &mut Context<Self>) {
        cx.spawn(async move |this, cx| {
            let res = call.await;
            let _ = this.update(cx, |v, cx| {
                match res {
                    Ok(plan) => {
                        if let Some(moment) = reaction {
                            crate::ui::playful::react(moment, Some(plan.persona_id.clone()), cx);
                        }
                        v.state.error = None;
                        v.state.upsert(plan);
                    }
                    Err(e) => v.state.error = Some(e.to_string()),
                }
                v.load_missing_texts(cx);
                cx.notify();
            });
        })
        .detach();
    }

    pub(super) fn open_plan_id(&self) -> Option<String> {
        self.state.open.as_ref().map(|d| d.plan_id.clone())
    }
}

impl Render for PlanView {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        render_plan_document(self, &self.state, self.dark, cx)
    }
}
