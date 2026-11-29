//! Text inputs owned by the Board screen (create card, comments, block reason, verdict reason).
use crate::i18n::tr;
use gpui_kit::component::input::InputState;
use gpui_kit::{AppContext, Context, Entity, Window};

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
            title: cx.new(|cx| InputState::new(window, cx).placeholder(tr("Card title…"))),
            body: cx.new(|cx| InputState::new(window, cx).placeholder(tr("What has to be done"))),
            comment: cx.new(|cx| InputState::new(window, cx).placeholder(tr("Add a comment…"))),
            block_reason: cx.new(|cx| InputState::new(window, cx).placeholder(tr("Why is it blocked?"))),
            verdict_reason: cx.new(|cx| InputState::new(window, cx).placeholder(tr("Why?"))),
        }
    }

    /// Re-translates the placeholders after a language change (they're fixed when the input is created).
    pub fn refresh_placeholders<V: 'static>(&self, window: &mut Window, cx: &mut Context<V>) {
        for (input, text) in [
            (&self.title, "Card title…"),
            (&self.body, "What has to be done"),
            (&self.comment, "Add a comment…"),
            (&self.block_reason, "Why is it blocked?"),
            (&self.verdict_reason, "Why?"),
        ] {
            input.update(cx, |s, cx| s.set_placeholder(tr(text), window, cx));
        }
    }
}
