//! Text fields (Compose `LabeledField`, `SearchBox`, `PromptField`). Labels are English and go through `tr`.
use crate::i18n::tr;
use crate::theme::PotionColors;
use crate::ui::icons::icon;
use gpui_kit::component::input::Input;
use gpui_kit::component::label::Label;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{div, px, Div, FontWeight, IntoElement, ParentElement, Styled};

/// Compact field: small label over the control; grows to share a row with its siblings.
pub fn field(label: &'static str, control: impl IntoElement) -> Div {
    div().flex_1().flex().flex_col().gap(px(3.0)).child(Label::new(tr(label)).text_xs()).child(control)
}

/// Form field: medium label over the control (persona editor).
pub fn labeled(label: &'static str, control: impl IntoElement) -> Div {
    div().flex().flex_col().gap(px(8.0)).child(Label::new(tr(label)).text_sm().font_weight(FontWeight::MEDIUM)).child(control)
}

/// Rounded `height` px box on `surface2` around a bare input, with an optional leading icon (search, comment).
pub fn pill_input(input: Input, height: f32, leading: Option<&'static str>, c: PotionColors) -> Div {
    div()
        .h(px(height))
        .px(px(12.0))
        .rounded_full()
        .bg(c.surface2)
        .flex()
        .items_center()
        .gap(px(6.0))
        .when_some(leading, |d, glyph| d.child(icon(glyph, 16.0, c.muted)))
        .child(div().flex_1().child(input.appearance(false)))
}

/// The rounded, outlined `surface2` shell of a message composer, `max_w` wide at most.
pub fn composer_shell(max_w: f32, c: PotionColors) -> Div {
    div().w_full().max_w(px(max_w)).rounded(px(20.0)).bg(c.surface2).border_1().border_color(c.border)
}
