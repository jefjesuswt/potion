//! Text inputs owned by the Board screen (create card, comments, block reason, verdict reason) and the
//! environment selector's menu.
use crate::ui::kit::{localized_input, PopoverState};
use gpui_kit::component::input::InputState;
use gpui_kit::{Context, Entity, Window};

pub struct BoardInputs {
    pub title: Entity<InputState>,
    pub body: Entity<InputState>,
    pub comment: Entity<InputState>,
    pub block_reason: Entity<InputState>,
    pub verdict_reason: Entity<InputState>,
    /// Escribirle al worker desde el detalle (feature steer-desde-la-tarjeta).
    pub steer: Entity<InputState>,
    pub env_menu: PopoverState,
}

impl BoardInputs {
    pub fn new<V: 'static>(window: &mut Window, cx: &mut Context<V>) -> Self {
        Self {
            title: localized_input(window, cx, "Card title…"),
            body: localized_input(window, cx, "What has to be done"),
            comment: localized_input(window, cx, "Add a comment…"),
            block_reason: localized_input(window, cx, "Why is it blocked?"),
            verdict_reason: localized_input(window, cx, "Why?"),
            steer: localized_input(window, cx, "Message the worker…"),
            env_menu: PopoverState::new(cx),
        }
    }

}
