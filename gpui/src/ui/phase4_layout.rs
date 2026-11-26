use crate::theme::theme_colors;
use gpui_kit::component::label::Label;
use gpui_kit::{div, px, FontWeight, InteractiveElement, IntoElement, ParentElement, Styled};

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

/// Centered placeholder for a screen with nothing to list yet: what it is for and how to start.
pub fn empty_state(
    id: &'static str,
    title: &'static str,
    body: &'static str,
    dark: bool,
) -> impl IntoElement {
    div()
        .id(id)
        .size_full()
        .min_h(px(240.0))
        .flex()
        .flex_col()
        .items_center()
        .justify_center()
        .gap(px(6.0))
        .child(Label::new(title).font_weight(FontWeight::SEMIBOLD))
        .child(
            div()
                .max_w(px(440.0))
                .text_center()
                .text_sm()
                .text_color(theme_colors(dark).muted)
                .child(body),
        )
}
