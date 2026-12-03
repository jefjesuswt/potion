//! Text inputs owned by the Board screen (create card, comments, block reason, verdict reason).
use crate::ui::kit::localized_input;
use gpui_kit::component::input::InputState;
use gpui_kit::{Context, Entity, Window};

pub struct BoardInputs {
    pub title: Entity<InputState>,
    pub body: Entity<InputState>,
    pub comment: Entity<InputState>,
    pub block_reason: Entity<InputState>,
    pub verdict_reason: Entity<InputState>,
}

impl BoardInputs {
    pub fn new<V: 'static>(window: &mut Window, cx: &mut Context<V>) -> Self {
        Self {
            title: localized_input(window, cx, "Card title…"),
            body: localized_input(window, cx, "What has to be done"),
            comment: localized_input(window, cx, "Add a comment…"),
            block_reason: localized_input(window, cx, "Why is it blocked?"),
            verdict_reason: localized_input(window, cx, "Why?"),
        }
    }

}
