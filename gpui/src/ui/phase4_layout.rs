use crate::theme::theme_colors;
use gpui_kit::component::label::Label;
use gpui_kit::{div, px, FontWeight, IntoElement, ParentElement, Styled};

pub fn section(title: &'static str, dark: bool) -> gpui_kit::Div {
    div()
        .flex()
        .flex_col()
        .gap(px(8.0))
        .p(px(12.0))
        .rounded(px(12.0))
        .bg(theme_colors(dark).surface2)
        .child(Label::new(title).font_weight(FontWeight::SEMIBOLD))
}

pub fn field(label: &'static str, control: impl IntoElement) -> impl IntoElement {
    div()
        .flex_1()
        .flex()
        .flex_col()
        .gap(px(3.0))
        .child(Label::new(label).text_xs())
        .child(control)
}
