//! Plan review actions of the shell: calls to the hub for the plan document and the chat card.
use crate::protocol::plan::{
    PlanCommentDeletePayload, PlanCommentPayload, PlanEditPayload, PlanIdPayload, PlanRequestChangesPayload, PlanReview,
    PlanVersion, PlanVersionPayload, PlansListPayload,
};
use crate::state::plan_state::PlanMode;
use crate::ui::phase4_inputs::{read_input, read_textarea, write_input, write_textarea};
use crate::ui::plan::blocks::split_blocks;
use crate::ui::plan::{PlanHost, PlanInputs};
use crate::ui::shell::ShellView;
use gpui_kit::{Context, Focusable, Window};
use serde::Serialize;
use std::sync::Arc;

impl ShellView {
    /// Every plan the hub knows (on connect).
    pub fn load_plans(&self, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            if let Ok(list) = client.call::<_, Vec<PlanReview>>("plans.list", &PlansListPayload::default()).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.plans.set_all(list);
                    v.load_missing_plan_texts(cx);
                    cx.notify();
                });
            }
        })
        .detach();
    }

    /// Texts the open document needs (the shown version and the one before it).
    pub fn load_missing_plan_texts(&self, cx: &mut Context<Self>) {
        for (plan_id, version) in self.state.plans.missing_texts() {
            let client = Arc::clone(&self.client);
            cx.spawn(async move |this, cx| {
                if let Ok(v) = client.call::<_, PlanVersion>("plan.version", &PlanVersionPayload { plan_id, version }).await {
                    let _ = this.update(cx, |view, cx| {
                        view.state.plans.texts.insert((v.plan_id, v.version), v.text);
                        cx.notify();
                    });
                }
            })
            .detach();
        }
    }

    /// Sends a plan command; the answer (the updated plan) replaces the local copy, an error shows as a notification.
    fn plan_call<P: Serialize + Send + 'static>(&self, msg: &'static str, payload: P, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let res = client.call::<_, PlanReview>(msg, &payload).await;
            let _ = this.update(cx, |v, cx| {
                match res {
                    Ok(plan) => {
                        v.state.plans.error = None;
                        v.state.plans.upsert(plan);
                    }
                    Err(e) => v.state.plans.error = Some(e.to_string()),
                }
                v.load_missing_plan_texts(cx);
                cx.notify();
            });
        })
        .detach();
    }

    fn open_plan_id(&self) -> Option<String> {
        self.state.plans.open.as_ref().map(|d| d.plan_id.clone())
    }
}

impl PlanHost for ShellView {
    fn plan_inputs(&self) -> &PlanInputs {
        &self.plan_inputs
    }

    fn on_open_plan(&mut self, plan_id: String, cx: &mut Context<Self>) {
        self.state.plans.open_plan(&plan_id);
        // The plan lives in the right panel's Agent tab, next to the chat.
        self.state.panel.tab = crate::state::panel_state::RightPanelTab::Agent;
        self.load_missing_plan_texts(cx);
        cx.notify();
    }

    fn on_close_plan(&mut self, cx: &mut Context<Self>) {
        self.state.plans.open = None;
        cx.notify();
    }

    fn on_show_plan_version(&mut self, version: u32, cx: &mut Context<Self>) {
        if let Some(doc) = self.state.plans.open.as_mut() {
            doc.shown = version;
            doc.commenting = None;
            if doc.mode == PlanMode::Edit {
                doc.mode = PlanMode::Read;
            }
        }
        self.load_missing_plan_texts(cx);
        cx.notify();
    }

    fn on_set_plan_mode(&mut self, mode: PlanMode, window: &mut Window, cx: &mut Context<Self>) {
        let Some(doc) = self.state.plans.open.clone() else { return };
        if mode == PlanMode::Edit {
            let text = self.state.plans.text(&doc.plan_id, doc.shown).unwrap_or_default().to_string();
            write_textarea(&self.plan_inputs.editor, text, window, cx);
        }
        if let Some(d) = self.state.plans.open.as_mut() {
            d.mode = mode;
            d.commenting = None;
        }
        self.load_missing_plan_texts(cx);
        cx.notify();
    }

    fn on_start_plan_comment(&mut self, block: Option<usize>, window: &mut Window, cx: &mut Context<Self>) {
        write_input(&self.plan_inputs.comment, "", window, cx);
        if let Some(d) = self.state.plans.open.as_mut() {
            d.commenting = block;
        }
        if block.is_some() {
            let handle = self.plan_inputs.comment.read(cx).focus_handle(cx);
            handle.focus(window, cx);
        }
        cx.notify();
    }

    fn on_send_plan_comment(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let text = read_input(&self.plan_inputs.comment, cx).trim().to_string();
        let Some(doc) = self.state.plans.open.clone() else { return };
        let Some(block) = doc.commenting.filter(|_| !text.is_empty()) else { return };
        let quote = self
            .state
            .plans
            .text(&doc.plan_id, doc.shown)
            .and_then(|t| split_blocks(t).into_iter().nth(block))
            .unwrap_or_default();
        write_input(&self.plan_inputs.comment, "", window, cx);
        if let Some(d) = self.state.plans.open.as_mut() {
            d.commenting = None;
        }
        self.plan_call("plan.comment", PlanCommentPayload { plan_id: doc.plan_id, version: doc.shown, block, quote, text }, cx);
    }

    fn on_delete_plan_comment(&mut self, comment_id: String, cx: &mut Context<Self>) {
        let Some(plan_id) = self.open_plan_id() else { return };
        self.plan_call("plan.comment.delete", PlanCommentDeletePayload { plan_id, comment_id }, cx);
    }

    fn on_save_plan_edit(&mut self, _window: &mut Window, cx: &mut Context<Self>) {
        let text = read_textarea(&self.plan_inputs.editor, cx);
        let Some(plan_id) = self.open_plan_id().filter(|_| !text.trim().is_empty()) else { return };
        if let Some(d) = self.state.plans.open.as_mut() {
            d.mode = PlanMode::Read;
        }
        self.plan_call("plan.edit", PlanEditPayload { plan_id, text }, cx);
    }

    fn on_approve_plan(&mut self, cx: &mut Context<Self>) {
        let Some(plan_id) = self.open_plan_id() else { return };
        self.plan_call("plan.approve", PlanIdPayload { plan_id }, cx);
    }

    fn on_request_plan_changes(&mut self, cx: &mut Context<Self>) {
        let Some(plan_id) = self.open_plan_id() else { return };
        self.plan_call("plan.requestChanges", PlanRequestChangesPayload { plan_id, message: None }, cx);
    }
}
