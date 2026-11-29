//! Plan review: the plan an agent presents with ExitPlanMode as a document you comment, edit,
//! compare between versions and approve (docs/features/plan-review.md).
pub mod blocks;
pub mod body;
pub mod card;
pub mod diff;
pub mod document;
pub mod comments;
pub mod status;

#[cfg(test)]
mod plan_test;

use crate::i18n::tr;
use crate::state::plan_state::PlanMode;
use gpui_kit::component::input::{InputState, TextareaState};
use gpui_kit::{AppContext, Context, Entity, Window};

/// What the plan views ask of the shell. Calls to the hub live in `shell_plan_actions.rs`.
pub trait PlanHost: Sized + 'static {
    fn plan_inputs(&self) -> &PlanInputs;
    fn on_open_plan(&mut self, plan_id: String, cx: &mut Context<Self>);
    fn on_close_plan(&mut self, cx: &mut Context<Self>);
    fn on_show_plan_version(&mut self, version: u32, cx: &mut Context<Self>);
    /// Entering `Edit` fills the editor with the shown version.
    fn on_set_plan_mode(&mut self, mode: PlanMode, window: &mut Window, cx: &mut Context<Self>);
    /// Opens the comment box on a block (`None` closes it).
    fn on_start_plan_comment(&mut self, block: Option<usize>, window: &mut Window, cx: &mut Context<Self>);
    fn on_send_plan_comment(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_delete_plan_comment(&mut self, comment_id: String, cx: &mut Context<Self>);
    fn on_save_plan_edit(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_approve_plan(&mut self, cx: &mut Context<Self>);
    fn on_request_plan_changes(&mut self, cx: &mut Context<Self>);
}

/// Text controls of the plan document: the comment box and the raw markdown editor.
pub struct PlanInputs {
    pub comment: Entity<InputState>,
    pub editor: Entity<TextareaState>,
}

impl PlanInputs {
    pub fn new<V: 'static>(window: &mut Window, cx: &mut Context<V>) -> Self {
        Self {
            comment: cx.new(|cx| InputState::new(window, cx).placeholder(tr("Comment on this block…"))),
            editor: cx.new(|cx| TextareaState::new(window, cx).placeholder(tr("The plan in markdown")).rows(24)),
        }
    }

    pub fn refresh_placeholders<V: 'static>(&self, window: &mut Window, cx: &mut Context<V>) {
        self.comment.update(cx, |s, cx| s.set_placeholder(tr("Comment on this block…"), window, cx));
        self.editor.update(cx, |s, cx| s.set_placeholder(tr("The plan in markdown"), window, cx));
    }
}
