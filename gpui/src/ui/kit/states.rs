//! Empty, loading, banner and progress states (Compose `EmptyState`, `EmptyHint`, `LoadingBox`, `Banner`,
//! `ProgressBar`).
use super::pill::Tone;
use crate::i18n::tr;
use crate::theme::PotionColors;
use crate::ui::icons::icon;
use gpui_kit::component::label::Label;
use gpui_kit::{div, px, Div, ElementId, FontWeight, Hsla, InteractiveElement, IntoElement, ParentElement, SharedString, Stateful, Styled};

/// Centred placeholder for a screen with nothing to show yet: what it is for and how to start.
/// Callers chain the actions as children.
pub fn empty_state(id: impl Into<ElementId>, title: Option<&'static str>, body: impl Into<SharedString>, c: PotionColors) -> Stateful<Div> {
    div()
        .id(id)
        .size_full()
        .min_h(px(240.0))
        .flex()
        .flex_col()
        .items_center()
        .justify_center()
        .gap(px(6.0))
        .children(title.map(|t| Label::new(t).font_weight(FontWeight::SEMIBOLD)))
        .child(div().max_w(px(440.0)).text_center().text_sm().text_color(c.muted).child(body.into()))
}

/// One muted line where a list or a panel has nothing (12 px; chain `.text_sm()` for more).
pub fn empty_hint(text: impl Into<SharedString>, c: PotionColors) -> Label {
    Label::new(text.into()).text_xs().text_color(c.muted)
}

/// Muted "Loading…" line, or `text` when given.
pub fn loading(text: Option<&'static str>, c: PotionColors) -> Label {
    Label::new(text.unwrap_or(tr("Loading…"))).text_sm().text_color(c.muted)
}

/// Rounded notice in `tone` with an icon; callers chain the action (retry, dismiss) as a child.
pub fn banner(tone: Tone, glyph: &'static str, text: impl IntoElement, c: PotionColors) -> Div {
    let (fg, bg) = tone.colors(c);
    div()
        .w_full()
        .flex()
        .items_center()
        .gap(px(10.0))
        .pl(px(14.0))
        .pr(px(8.0))
        .py(px(8.0))
        .rounded(px(16.0))
        .bg(bg)
        .text_sm()
        .text_color(fg)
        .child(icon(glyph, 18.0, fg))
        .child(div().flex_1().child(text))
}

/// Track color for [`progress`] that keeps contrast over `surface`, `surface2` (hover) and `surface3` (selected).
pub fn progress_track_color(c: PotionColors) -> Hsla {
    c.fg.opacity(if c.is_dark { 0.16 } else { 0.14 })
}

/// Horizontal bar `width`×`height` filled to `fraction` (0..=1) with `color`.
pub fn progress(fraction: f32, width: f32, height: f32, color: Hsla, c: PotionColors) -> Div {
    let fill = width * fraction.clamp(0.0, 1.0);
    div()
        .w(px(width))
        .h(px(height))
        .rounded_full()
        .bg(progress_track_color(c))
        .child(div().h_full().rounded_full().bg(color).w(px(fill)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::theme::{dark_colors, light_colors};

    #[test]
    fn progress_track_contrasts_with_row_backgrounds_in_both_themes() {
        for c in [light_colors(), dark_colors()] {
            let track = progress_track_color(c);
            assert_ne!(track, c.surface);
            assert_ne!(track, c.surface2);
            assert_ne!(track, c.surface3);
            assert!(track.a > 0.0 && track.a < 0.5);
        }
    }
}
