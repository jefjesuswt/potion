//! Shared motion components for GPUI (`docs/features/pipeline.md`, `docs/decisions/0043-potion-ludica.md`).
//! All `.with_animation` usage lives here so animations stay brief, smooth and respect `reduce_motion`.
use crate::ui::icons::icon;
use gpui_kit::{
    div, point, px, radians, Animation, AnimationExt, BoxShadow, ElementId, Hsla, IntoElement,
    ParentElement, Stateful, Styled, Transformation,
};
use std::f32::consts::{PI, TAU};
use std::time::Duration;

/// Smooth 0 → 1 → 0 wave over `t ∈ [0, 1]` with zero discontinuity at loop boundaries.
pub fn breathing_wave(t: f32) -> f32 {
    0.5 - 0.5 * (t.clamp(0.0, 1.0) * TAU).cos()
}

/// One-shot pop scale 1.0 → 1.25 → 1.0 over `t ∈ [0, 1]` (300 ms).
pub fn pop_scale(t: f32) -> f32 {
    1.0 + 0.25 * (t.clamp(0.0, 1.0) * PI).sin()
}

/// Damped 3-oscillation horizontal shake over `t ∈ [0, 1]` (400 ms), settling at 0.
pub fn shake_offset_px(t: f32, amplitude: f32) -> f32 {
    let t = t.clamp(0.0, 1.0);
    (1.0 - t) * (t * 3.0 * TAU).sin() * amplitude
}

/// Staggered opacity for 3 waiting dots pulsing in sequence (`index` in 0..3).
pub fn dot_wave_opacity(t: f32, index: usize) -> f32 {
    let phase = (t - (index as f32) / 3.0).rem_euclid(1.0);
    0.25 + 0.75 * breathing_wave(phase)
}

/// Rotating arc spinner (1 turn / second), e.g. around an active pipeline step.
pub fn spinner_ring(id: impl Into<ElementId>, size_px: f32, color: Hsla) -> impl IntoElement {
    icon("spinner-arc", size_px, color).with_animation(
        id,
        Animation::new(Duration::from_millis(1_000)).repeat(),
        |el, delta| el.with_transformation(Transformation::rotate(radians(delta * TAU))),
    )
}

/// Three tiny dots pulsing slowly in sequence (1.5 s loop), e.g. under a waiting step.
pub fn waiting_dots(id: impl Into<ElementId>, color: Hsla) -> impl IntoElement {
    div()
        .flex()
        .items_center()
        .justify_center()
        .gap(px(2.0))
        .with_animation(
            id,
            Animation::new(Duration::from_millis(1_500)).repeat(),
            move |container, delta| {
                container.children((0..3).map(|i| {
                    div()
                        .size(px(3.0))
                        .rounded_full()
                        .bg(color.opacity(dot_wave_opacity(delta, i)))
                }))
            },
        )
}

/// Soft pulsing ring opacity (1.6 s loop), e.g. on a Ready step.
pub fn pulse_ring(id: impl Into<ElementId>, size_px: f32, color: Hsla) -> impl IntoElement {
    div()
        .size(px(size_px))
        .rounded_full()
        .border(px(1.5))
        .with_animation(
            id,
            Animation::new(Duration::from_millis(1_600)).repeat(),
            move |el, delta| el.border_color(color.opacity(0.25 + 0.7 * breathing_wave(delta))),
        )
}

/// One-shot pop dot (scale 1 → 1.25 → 1 in 300 ms) inside a fixed frame so layout never shifts.
pub fn pop_dot(id: impl Into<ElementId>, base_px: f32, color: Hsla) -> impl IntoElement {
    let frame = (base_px * 1.3).ceil();
    div()
        .size(px(frame))
        .flex()
        .items_center()
        .justify_center()
        .child(div().rounded_full().bg(color).with_animation(
            id,
            Animation::new(Duration::from_millis(300)),
            move |el, delta| el.size(px(base_px * pop_scale(delta))),
        ))
}

/// One-shot short horizontal shake (3 oscillations in 400 ms).
pub fn shake_box(
    id: impl Into<ElementId>,
    child: impl IntoElement,
    amplitude: f32,
) -> impl IntoElement {
    div().child(child).with_animation(
        id,
        Animation::new(Duration::from_millis(400)),
        move |el, delta| el.ml(px(shake_offset_px(delta, amplitude))),
    )
}

/// Wraps a stateful container (e.g. a card that needs your attention) with a smooth 2 s breathing glow.
pub fn breathing_glow(
    id: impl Into<ElementId>,
    el: Stateful<gpui_kit::Div>,
    color: Hsla,
) -> impl IntoElement {
    el.with_animation(
        id,
        Animation::new(Duration::from_millis(2_000)).repeat(),
        move |card, delta| {
            let w = breathing_wave(delta);
            card.shadow(vec![BoxShadow {
                color: color.opacity(0.14 + 0.30 * w),
                offset: point(px(0.0), px(0.0)),
                blur_radius: px(5.0 + 7.0 * w),
                spread_radius: px(0.5 + 1.5 * w),
                inset: false,
            }])
        },
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn breathing_wave_is_smooth_and_periodic() {
        assert!((breathing_wave(0.0) - 0.0).abs() < 1e-5);
        assert!((breathing_wave(0.5) - 1.0).abs() < 1e-5);
        assert!((breathing_wave(1.0) - 0.0).abs() < 1e-5);
    }

    #[test]
    fn pop_scale_peaks_at_1_25_and_returns_to_1() {
        assert!((pop_scale(0.0) - 1.0).abs() < 1e-5);
        assert!((pop_scale(0.5) - 1.25).abs() < 1e-5);
        assert!((pop_scale(1.0) - 1.0).abs() < 1e-5);
    }

    #[test]
    fn shake_offset_starts_and_ends_at_zero_with_three_cycles() {
        assert!((shake_offset_px(0.0, 4.0)).abs() < 1e-5);
        assert!((shake_offset_px(1.0, 4.0)).abs() < 1e-5);
        assert!(shake_offset_px(1.0 / 12.0, 4.0) > 2.0);
        assert!(shake_offset_px(3.0 / 12.0, 4.0) < -2.0);
    }

    #[test]
    fn waiting_dots_are_staggered_and_bounded() {
        for step in 0..10 {
            let t = step as f32 / 10.0;
            let ops: Vec<f32> = (0..3).map(|i| dot_wave_opacity(t, i)).collect();
            for op in &ops {
                assert!(*op >= 0.24 && *op <= 1.01);
            }
            assert!((ops[0] - ops[1]).abs() > 1e-3 || (ops[1] - ops[2]).abs() > 1e-3);
        }
    }
}
