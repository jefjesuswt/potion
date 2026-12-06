//! Floating menu pieces shared by the sidebar "+" menu and the navigation menu (Compose `ComposerMenu`).
use crate::theme::PotionColors;
use crate::ui::icons::icon;
use gpui_kit::component::label::Label;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{div, px, Div, ElementId, InteractiveElement, ParentElement, Stateful, Styled};

/// Rounded card that holds the options.
pub fn menu_card(c: PotionColors) -> Div {
    div()
        .p(px(6.0))
        .rounded(px(16.0))
        .bg(c.surface2)
        .border_1()
        .border_color(c.border)
        .shadow_lg()
        .flex()
        .flex_col()
        .gap(px(1.0))
}

/// One option: icon + label; callers add a trailing badge and the click handler.
pub fn menu_option(id: impl Into<ElementId>, glyph: &'static str, label: impl Into<gpui_kit::SharedString>, selected: bool, c: PotionColors) -> Stateful<Div> {
    div()
        .id(id)
        .flex()
        .items_center()
        .gap(px(10.0))
        .px(px(12.0))
        .py(px(8.0))
        .rounded(px(10.0))
        .cursor_pointer()
        .when(selected, |d| d.bg(c.surface3))
        .hover(move |d| d.bg(c.surface3))
        .child(icon(glyph, 18.0, c.fg))
        .child(div().flex_1().child(Label::new(label).text_color(c.fg)))
}
