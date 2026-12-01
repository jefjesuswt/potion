//! Overlay and badge painting for animated mascots: halo, sweat drop, bubbles, dots, sparkles,
//! alert "!" badge and primary coordinator star (PORTING.md §Overlays & §Palette).
use super::animator::MascotFrame;
use super::keyframes::Xf;
use super::paths::{circle_fill, circle_stroke, fill_path, parse_cached, stroke_path, Mat2D};
use super::spec::{ui, Shape, SizeTier};
use gpui_kit::{rgb, Hsla, Window};

const SWEAT: &str = "M0 -5C2.6 -1.6 3.6 0.4 3.6 2A3.6 3.6 0 0 1 -3.6 2C-3.6 0.4 -2.6 -1.6 0 -5Z";
const SPARK: &str = "M0 -6Q1 -1 6 0Q1 1 0 6Q-1 1 -6 0Q-1 -1 0 -6Z";
const STAR: &str = "M-0.45 -5.89Q0 -7 0.45 -5.89L1.63 -2.97Q1.82 -2.51 2.32 -2.47L5.46 -2.25Q6.66 -2.16 5.74 -1.39L3.33 0.64Q2.95 0.96 3.07 1.45L3.82 4.49Q4.11 5.66 3.09 5.03L0.42 3.36Q0 3.1 -0.42 3.36L-3.09 5.03Q-4.11 5.66 -3.82 4.49L-3.07 1.45Q-2.95 0.96 -3.33 0.64L-5.74 -1.39Q-6.66 -2.16 -5.46 -2.25L-2.32 -2.47Q-1.82 -2.51 -1.63 -2.97Z";
const ALERT_LINE: &str = "M0 -6V1";

const BUBBLES: [((f32, f32), f32); 3] = [((-3.0, 0.0), 3.4), ((3.5, 0.0), 2.5), ((0.0, 0.0), 3.0)];
const DOTS: [(f32, f32); 3] = [(-8.5, 0.0), (0.0, 0.0), (8.5, 0.0)];

pub fn color_alpha(hex: u32, alpha: f32) -> Hsla {
    let c: Hsla = rgb(hex).into();
    c.opacity(alpha.clamp(0.0, 1.0))
}

pub fn paint_halo(window: &mut Window, root: Mat2D, shape: &Shape, tier: SizeTier, xf: Xf, fill: u32) {
    if xf.o <= 0.01 {
        return;
    }
    let (hx, hy, hr) = shape.halo;
    let hm = root.then_scale_about(xf.sx, xf.sy, hx, hy);
    let sw = if tier.small { 5.0 } else { 3.0 };
    if let Some(p) = circle_stroke(hx, hy, hr, sw, hm) {
        window.paint_path(p, color_alpha(fill, xf.o));
    }
}

pub fn paint_sweat(window: &mut Window, face_m: Mat2D, shape: &Shape, xf: Xf, eye: u32) {
    if xf.o <= 0.01 {
        return;
    }
    let sm = face_m.then_translate(shape.sweat.0 + xf.tx, shape.sweat.1 + xf.ty);
    if let Some(p) = fill_path(&parse_cached(SWEAT), sm) {
        window.paint_path(p, color_alpha(eye, xf.o));
    }
}

pub fn paint_bubbles(
    window: &mut Window,
    base: Mat2D,
    shape: &Shape,
    tier: SizeTier,
    bubbles: &[Option<Xf>; 3],
    fill: u32,
) {
    let emit_m = base.then_translate(shape.emit.0, shape.emit.1).then_scale(tier.cue_scale, tier.cue_scale);
    for (i, slot) in bubbles.iter().enumerate() {
        let Some(xf) = slot else { continue };
        if xf.o <= 0.01 || xf.sx <= 0.01 {
            continue;
        }
        let ((cx, cy), r) = BUBBLES[i];
        if let Some(p) = circle_fill(cx + xf.tx, cy + xf.ty, r * xf.sx, emit_m) {
            window.paint_path(p, color_alpha(fill, xf.o));
        }
    }
}

pub fn paint_cue_overlays(
    window: &mut Window,
    base: Mat2D,
    shape: &Shape,
    tier: SizeTier,
    frame: &MascotFrame,
    dark: bool,
) {
    let m = &frame.motion;
    let cue_m = base.then_translate(shape.cue.0, shape.cue.1).then_scale(tier.cue_scale, tier.cue_scale);
    for (i, slot) in m.dots.iter().enumerate() {
        let Some(xf) = slot else { continue };
        if xf.o <= 0.01 {
            continue;
        }
        let (dx, dy) = DOTS[i];
        if let Some(p) = circle_fill(dx, dy, 3.8 * xf.sx, cue_m) {
            window.paint_path(p, color_alpha(frame.ink.fill, xf.o));
        }
    }
    if let Some(xf) = m.sparkles[0] {
        paint_spark(window, cue_m, xf, frame.ink.fill);
    }
    if let Some(xf) = m.sparkles[1] {
        let sm = cue_m.then_translate(-13.0, 11.0).then_scale(0.6, 0.6);
        paint_spark(window, sm, xf, frame.ink.fill);
    }
    if let Some(xf) = m.alert {
        if xf.o > 0.01 && xf.sx > 0.01 {
            let am = cue_m.then_xf(xf, 0.0, 0.0);
            if let Some(p) = circle_fill(0.0, 0.0, 12.5, am) {
                window.paint_path(p, color_alpha(ui::ALERT, xf.o));
            }
            if let Some(p) = circle_stroke(0.0, 0.0, 12.5, 3.5, am) {
                window.paint_path(p, color_alpha(ui::ring(dark), xf.o));
            }
            if let Some(p) = stroke_path(&parse_cached(ALERT_LINE), 3.6, am) {
                window.paint_path(p, color_alpha(ui::ALERT_INK, xf.o));
            }
            if let Some(p) = circle_fill(0.0, 6.0, 2.0, am) {
                window.paint_path(p, color_alpha(ui::ALERT_INK, xf.o));
            }
        }
    }
}

fn paint_spark(window: &mut Window, base: Mat2D, xf: Xf, fill: u32) {
    if xf.o <= 0.01 || xf.sx <= 0.01 {
        return;
    }
    let sm = base.then_xf(xf, 0.0, 0.0);
    if let Some(p) = fill_path(&parse_cached(SPARK), sm) {
        window.paint_path(p, color_alpha(fill, xf.o));
    }
}

pub fn paint_primary_badge(window: &mut Window, base: Mat2D, tier: SizeTier, dark: bool) {
    let bm = base.then_translate(83.0, 84.0).then_scale(tier.badge_scale, tier.badge_scale);
    if let Some(p) = circle_fill(0.0, 0.0, 12.5, bm) {
        window.paint_path(p, color_alpha(ui::badge(dark), 1.0));
    }
    if let Some(p) = circle_stroke(0.0, 0.0, 12.5, 3.5, bm) {
        window.paint_path(p, color_alpha(ui::ring(dark), 1.0));
    }
    if let Some(p) = fill_path(&parse_cached(STAR), bm.then_scale(1.12, 1.12)) {
        window.paint_path(p, color_alpha(ui::STAR, 1.0));
    }
}
