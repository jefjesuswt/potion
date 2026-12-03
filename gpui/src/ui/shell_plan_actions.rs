//! The shell's side of plan review: opening a plan from the chat card or the Agent tab, and laying out the
//! `PlanView` entity in the right panel while a plan is open.
use crate::protocol::plan::PlanReview;
use crate::state::panel_state::RightPanelTab;
use crate::ui::plan::PlanCardHost;
use crate::ui::shell::ShellView;
use gpui_kit::{AnyElement, Context, IntoElement};

impl PlanCardHost for ShellView {
    fn on_open_plan(&mut self, plan_id: String, cx: &mut Context<Self>) {
        self.plan.update(cx, |p, cx| p.open(&plan_id, cx));
        // The plan lives in the right panel's Agent tab, next to the chat.
        self.state.panel.tab = RightPanelTab::Agent;
        cx.notify();
    }
}

impl ShellView {
    /// The open session's plan (for the chat card and the Agent tab).
    pub(crate) fn session_plan(&self, cx: &gpui_kit::App) -> Option<PlanReview> {
        let session = self.state.active_session()?;
        self.plan.read(cx).state.for_session(&session.id).cloned()
    }

    /// The plan document while one is open (it takes the Agent tab's place).
    pub(crate) fn show_plan_document(&mut self, cx: &mut Context<Self>) -> Option<AnyElement> {
        if self.plan.read(cx).state.open.is_none() {
            return None;
        }
        let dark = self.state.dark_mode;
        self.plan.update(cx, |p, _| p.set_dark(dark));
        Some(self.plan.clone().into_any_element())
    }
}
