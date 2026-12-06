//! Pill buttons, segmented choices and round icon buttons (Compose `PrimaryPill`, `SegmentChip`, `IconAction`).
use crate::theme::PotionColors;
use crate::ui::icons::icon;
use gpui_kit::base::{ObservedElement, TestSupportExt};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::Sizable;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{div, px, AnyElement, Div, ElementId, InteractiveElement, ParentElement, SharedString, Stateful, StatefulInteractiveElement, Styled};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PillVariant {
    Primary,
    /// The library's default button: neutral fill (retry on a banner).
    Plain,
    Ghost,
    Outline,
    Danger,
}

/// Fully rounded button; callers chain `.small()`, `.disabled(..)`, `.on_click(..)`.
pub fn pill_button(id: impl Into<ElementId>, label: impl Into<SharedString>, variant: PillVariant) -> Button {
    let b = Button::new(id).label(label).rounded(px(999.0));
    match variant {
        PillVariant::Primary => b.primary(),
        PillVariant::Plain => b,
        PillVariant::Ghost => b.ghost(),
        PillVariant::Outline => b.outline(),
        PillVariant::Danger => b.danger().outline(),
    }
}

/// How a segment looks while it is not chosen (chosen is always filled with the primary colour, except
/// `Toggle`, the multi-select chip, which tints itself with the info colour).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SegmentLook {
    /// Small, transparent: settings choices, persona editor chips, plan versions.
    Ghost,
    /// Small, outlined: plan modes.
    Outline,
    /// Regular size on `surface2`: board filters and columns.
    Filled,
    /// Small, outlined, info tint when chosen: pick several (debate and arena participants).
    Toggle,
}

/// One option of a segmented choice. `leading` (a mascot, an icon) goes before the text.
pub fn segment(id: impl Into<ElementId>, label: impl Into<SharedString>, selected: bool, look: SegmentLook, leading: Option<AnyElement>) -> Button {
    let b = Button::new(id).rounded(px(999.0));
    let b = match leading {
        // Texto plano en un div: hereda el color del botón. `Label` fija el suyo y, elegido (fondo primario), no se leía.
        Some(el) => b.child(el).child(div().whitespace_nowrap().child(label.into())),
        None => b.label(label),
    };
    let b = if look == SegmentLook::Filled { b } else { b.small() };
    match (look, selected) {
        (SegmentLook::Toggle, true) => b.info().outline(),
        (_, true) => b.primary(),
        (SegmentLook::Ghost, false) => b.ghost(),
        (SegmentLook::Filled, false) => b.secondary(),
        (SegmentLook::Outline | SegmentLook::Toggle, false) => b.outline(),
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum IconFill {
    /// Transparent; `surface3` while `active` or hovered (so it also shows over a hovered row).
    Ghost,
    /// On `surface2`.
    Surface,
    /// On the primary colour (send).
    Primary,
    /// On the error background (stop, interrupt).
    Danger,
}

/// Round icon button of `size` 28 / 32 / 38 / 44 px; callers chain `.on_click(..)`. UI tests find it by id.
pub fn icon_button(id: impl Into<ElementId>, glyph: &'static str, size: f32, fill: IconFill, active: bool, c: PotionColors) -> ObservedElement<Stateful<Div>> {
    icon_button_inner(id, glyph, size, fill, None, active, c)
}

/// Icon button with an accessible label, read by screen readers, `ctl tree` and UI tests
/// (`find(id).label()`): for icon-only buttons like "Jump to latest", whose text lives nowhere else.
pub fn labeled_icon_button(id: impl Into<ElementId>, glyph: &'static str, size: f32, fill: IconFill, label: impl Into<SharedString>, active: bool, c: PotionColors) -> ObservedElement<Stateful<Div>> {
    icon_button_inner(id, glyph, size, fill, Some(label.into()), active, c)
}

#[allow(clippy::too_many_arguments)]
fn icon_button_inner(id: impl Into<ElementId>, glyph: &'static str, size: f32, fill: IconFill, label: Option<SharedString>, active: bool, c: PotionColors) -> ObservedElement<Stateful<Div>> {
    let (bg, fg, hover) = match fill {
        IconFill::Ghost => (active.then_some(c.surface3), if active { c.fg } else { c.muted }, Some(c.surface3)),
        IconFill::Surface => (Some(c.surface2), c.fg, Some(c.surface3)),
        IconFill::Primary => (Some(c.primary), c.on_primary, None),
        IconFill::Danger => (Some(c.err_bg), c.err, None),
    };
    let solid = matches!(fill, IconFill::Primary | IconFill::Danger);
    let glyph_px = if size <= 28.0 { 14.0 } else if size <= 32.0 && solid { 16.0 } else { 18.0 };
    div()
        .id(id)
        .size(px(size))
        .flex_none()
        .rounded_full()
        .cursor_pointer()
        .flex()
        .items_center()
        .justify_center()
        .when_some(bg, |d, bg| d.bg(bg))
        .when_some(hover, |d, h| d.hover(move |s| s.bg(h)))
        .when_some(label, |d, l| d.aria_label(l))
        .child(icon(glyph, glyph_px, fg))
        .test_support()
}
