//! PlanView handlers for the plan document: versions, modes, comments, edits and the decision.
use super::blocks::split_blocks;
use super::view::PlanView;
use super::{PlanHost, PlanInputs};
use crate::protocol::plan::{PlanCommentDeletePayload, PlanCommentPayload, PlanEditPayload, PlanIdPayload, PlanRequestChangesPayload};
use crate::state::plan_state::PlanMode;
use crate::ui::inputs::{read_input, read_textarea, write_input, write_textarea};
use gpui_kit::{Context, Focusable, Window};

impl PlanHost for PlanView {
    fn plan_inputs(&self) -> &PlanInputs {
        &self.inputs
    }

    fn on_close_plan(&mut self, cx: &mut Context<Self>) {
        self.state.open = None;
        cx.notify();
    }

    fn on_show_plan_version(&mut self, version: u32, cx: &mut Context<Self>) {
        if let Some(doc) = self.state.open.as_mut() {
            doc.shown = version;
            doc.commenting = None;
            if doc.mode == PlanMode::Edit {
                doc.mode = PlanMode::Read;
            }
        }
        self.load_missing_texts(cx);
        cx.notify();
    }

    fn on_set_plan_mode(&mut self, mode: PlanMode, window: &mut Window, cx: &mut Context<Self>) {
        let Some(doc) = self.state.open.clone() else { return };
        if mode == PlanMode::Edit {
            let text = self.state.text(&doc.plan_id, doc.shown).unwrap_or_default().to_string();
            write_textarea(&self.inputs.editor, text, window, cx);
        }
        if let Some(d) = self.state.open.as_mut() {
            d.mode = mode;
            d.commenting = None;
        }
        self.load_missing_texts(cx);
        cx.notify();
    }

    fn on_start_plan_comment(&mut self, block: Option<usize>, window: &mut Window, cx: &mut Context<Self>) {
        write_input(&self.inputs.comment, "", window, cx);
        if let Some(d) = self.state.open.as_mut() {
            d.commenting = block;
        }
        if block.is_some() {
            let handle = self.inputs.comment.read(cx).focus_handle(cx);
            handle.focus(window, cx);
        }
        cx.notify();
    }

    fn on_send_plan_comment(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let text = read_input(&self.inputs.comment, cx).trim().to_string();
        let Some(doc) = self.state.open.clone() else { return };
        let Some(block) = doc.commenting.filter(|_| !text.is_empty()) else { return };
        let quote = self
            .state
            .text(&doc.plan_id, doc.shown)
            .and_then(|t| split_blocks(t).into_iter().nth(block))
            .unwrap_or_default();
        write_input(&self.inputs.comment, "", window, cx);
        if let Some(d) = self.state.open.as_mut() {
            d.commenting = None;
        }
        self.apply_answer(self.api.comment(PlanCommentPayload { plan_id: doc.plan_id, version: doc.shown, block, quote, text }), cx);
    }

    fn on_delete_plan_comment(&mut self, comment_id: String, cx: &mut Context<Self>) {
        let Some(plan_id) = self.open_plan_id() else { return };
        self.apply_answer(self.api.delete_comment(PlanCommentDeletePayload { plan_id, comment_id }), cx);
    }

    fn on_save_plan_edit(&mut self, _window: &mut Window, cx: &mut Context<Self>) {
        let text = read_textarea(&self.inputs.editor, cx);
        let Some(plan_id) = self.open_plan_id().filter(|_| !text.trim().is_empty()) else { return };
        if let Some(d) = self.state.open.as_mut() {
            d.mode = PlanMode::Read;
        }
        self.apply_answer(self.api.edit(PlanEditPayload { plan_id, text }), cx);
    }

    fn on_approve_plan(&mut self, cx: &mut Context<Self>) {
        let Some(plan_id) = self.open_plan_id() else { return };
        self.apply_answer_reacting(self.api.approve(PlanIdPayload { plan_id }), Some(crate::ui::playful::Moment::PlanApproved), cx);
    }

    fn on_request_plan_changes(&mut self, cx: &mut Context<Self>) {
        let Some(plan_id) = self.open_plan_id() else { return };
        self.apply_answer(self.api.request_changes(PlanRequestChangesPayload { plan_id, message: None }), cx);
    }
}
