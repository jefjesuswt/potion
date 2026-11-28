//! Selectable list row (Compose `ListRow`): sidebar, personas, settings nav, panel lists.
use crate::theme::PotionColors;
use gpui_kit::base::{ObservedElement, TestSupportExt};
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{div, px, AnyElement, Div, ElementId, InteractiveElement, IntoElement, ParentElement, Stateful, Styled};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Density {
    /// Small panel lists (files, folders): 8×6, radius 8.
    Compact,
    /// Icon or small mascot rows: 10×8, radius 12.
    Normal,
    /// Rows led by a 36 px mascot: 8 left, 10 right, 8 vertical, radius 12.
    Media,
}

/// Clickable row shell: `surface3` while `selected`, `surface2` on hover (`surface3` when `raised`, i.e. the
/// row sits on a `surface2` box). Callers add the leading element, [`row_text`], the trailing elements and
/// `.on_click(..)`; an indent is `.pl(..)`, an inset `.mx(..)`. UI tests find it by id.
pub fn list_row(id: impl Into<ElementId>, density: Density, selected: bool, raised: bool, c: PotionColors) -> ObservedElement<Stateful<Div>> {
    let hover = if raised { c.surface3 } else { c.surface2 };
    let d = div().id(id).cursor_pointer().flex().items_center().when(selected, |s| s.bg(c.surface3)).hover(move |s| s.bg(hover));
    let d = match density {
        Density::Compact => d.gap(px(8.0)).px(px(8.0)).py(px(6.0)).rounded(px(8.0)),
        Density::Normal => d.gap(px(10.0)).px(px(10.0)).py(px(8.0)).rounded(px(12.0)),
        Density::Media => d.gap(px(10.0)).pl(px(8.0)).pr(px(10.0)).py(px(8.0)).rounded(px(12.0)),
    };
    d.test_support()
}

/// Title over an optional subtitle, taking the row's free width.
pub fn row_text(title: impl IntoElement, subtitle: Option<AnyElement>) -> Div {
    div().flex_1().min_w_0().flex().flex_col().child(title).children(subtitle)
}
