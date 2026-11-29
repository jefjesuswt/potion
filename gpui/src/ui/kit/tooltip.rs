//! Shared styled tooltip builder for GPUI elements (`StatefulInteractiveElement::tooltip`).
use crate::theme::PotionColors;
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, px, AnyView, App, AppContext, Context, InteractiveElement, IntoElement, ParentElement,
    Render, SharedString, Styled, Window,
};

struct TextTooltip {
    id: &'static str,
    text: SharedString,
    c: PotionColors,
}

impl Render for TextTooltip {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .id(self.id)
            .px(px(8.0))
            .py(px(4.0))
            .rounded(px(8.0))
            .bg(self.c.surface2)
            .border_1()
            .border_color(self.c.border)
            .shadow_md()
            .child(Label::new(self.text.clone()).text_xs().text_color(self.c.fg))
    }
}

/// Builds a tooltip closure for `.tooltip(text_tooltip(id, text, c))`.
pub fn text_tooltip(
    id: &'static str,
    text: impl Into<SharedString>,
    c: PotionColors,
) -> impl Fn(&mut Window, &mut App) -> AnyView + 'static {
    let text: SharedString = text.into();
    move |_, cx| {
        let text = text.clone();
        cx.new(move |_| TextTooltip { id, text, c }).into()
    }
}
