//! Inner cards (Compose `InsetCard` / `GroupCard`) and the icon tile.
use crate::theme::PotionColors;
use crate::ui::icons::icon;
use gpui_kit::{div, px, Div, Hsla, ParentElement, Styled};

/// A column on `fill` (`c.surface`, `c.surface2` or `c.surface3`) with `radius` corners and `padding`,
/// optionally outlined with `c.border`. Clickable cards chain `.id(..)`, `.hover(..)` and `.on_click(..)`.
pub fn card(fill: Hsla, radius: f32, padding: f32, bordered: bool, c: PotionColors) -> Div {
    let d = div().flex().flex_col().p(px(padding)).rounded(px(radius)).bg(fill);
    if bordered { d.border_1().border_color(c.border) } else { d }
}

/// Rounded 36 px box with an 18 px icon (Compose `IconTile`).
pub fn icon_tile(glyph: &'static str, color: Hsla, c: PotionColors) -> Div {
    div().flex_none().size(px(36.0)).rounded(px(10.0)).bg(c.surface2).flex().items_center().justify_center().child(icon(glyph, 18.0, color))
}
