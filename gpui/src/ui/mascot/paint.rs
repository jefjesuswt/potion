//! Native GPUI vector painter for animated mascots (`window.paint_path`).
//! Layer tree matches `PORTING.md` §Layer tree and Compose `MascotPainter.kt`:
//! halo → action [ hop [ bob [ breathe [ head(body, neck, eyes, sweat, hat) ] ], bubbles, cue, badge ] ].
use super::anchors::{hat_anchor, neck_anchor, Anchor};
use super::animator::{EyeDraw, EyeFrame, MascotFrame};
use super::outfit::{hat_art, neck_art, Outfit, OutfitLayer};
use super::overlays::{
    color_alpha, paint_bubbles, paint_cue_overlays, paint_halo, paint_primary_badge, paint_sweat,
};
use super::paths::{eye_oval_path, fill_path, parse_cached, stroke_path, Mat2D};
use super::spec::{Shape, Shine, SizeTier};
use gpui_kit::{rgb, Bounds, Hsla, Pixels, Window};
use std::f32::consts::PI;

const EYE_SIZE: f32 = 1.3;
const EYE_RX: f32 = 4.4;
const EYE_RY: f32 = 6.6;
const EYE_STROKE: f32 = 4.2;
const SHINE_ALPHA: f32 = 0.3;

const FACE_DEPTH: f32 = 30.0;
const FACE_DEPTH_Y: f32 = 22.0;
const PITCH_SQUASH: f32 = 0.08;
const BODY_TURN: f32 = 0.35;
const BODY_RADIUS: f32 = 0.8;
const HAT_SHIFT: f32 = 5.0;
const HAT_SHIFT_Y: f32 = 3.0;
const NECK_FOLLOW: f32 = 0.8;

const EYE_CLOSED: &str = "M-5 0.5Q0 3.5 5 0.5";
const EYE_HAPPY: &str = "M-5 2.5Q0 -4.5 5 2.5";
const EYE_ERROR_L: &str = "M-3.5 -4.5L3 0L-3.5 4.5";
const EYE_ERROR_R: &str = "M3.5 -4.5L-3 0L3.5 4.5";
const EYE_CROSS: &str = "M-4 -4.5L4 4.5M4 -4.5L-4 4.5";

#[allow(clippy::too_many_arguments)]
pub fn paint_mascot(
    window: &mut Window,
    bounds: Bounds<Pixels>,
    shape: &Shape,
    tier: SizeTier,
    frame: &MascotFrame,
    primary: bool,
    dark: bool,
    outfit: Outfit,
) {
    let sx = f32::from(bounds.size.width) / 100.0;
    let sy = f32::from(bounds.size.height) / 100.0;
    if sx <= 0.0 || sy <= 0.0 {
        return;
    }
    let root = Mat2D::translate(f32::from(bounds.origin.x), f32::from(bounds.origin.y)).then_scale(sx, sy);
    let m = &frame.motion;
    let pivot = (50.0, shape.origin_y);

    if let Some(hxf) = m.halo {
        paint_halo(window, root, shape, tier, hxf, frame.ink.fill);
    }

    let action_m = root.then_xf(frame.head.xf, pivot.0, pivot.1);
    let hop_m = action_m.then_xf(m.hop, pivot.0, pivot.1);
    let bob_m = hop_m.then_xf(m.bob, pivot.0, pivot.1);
    let breathe_m = bob_m.then_xf(m.breathe, pivot.0, pivot.1);

    paint_head(window, breathe_m, shape, tier, frame, pivot, outfit);
    paint_bubbles(window, hop_m, shape, tier, &m.bubbles, frame.ink.fill);
    paint_cue_overlays(window, hop_m, shape, tier, frame, dark);
    if primary {
        paint_primary_badge(window, hop_m, tier, dark);
    }
}

fn paint_head(
    window: &mut Window,
    base: Mat2D,
    shape: &Shape,
    tier: SizeTier,
    frame: &MascotFrame,
    pivot: (f32, f32),
    outfit: Outfit,
) {
    let yaw = frame.head.yaw * (PI / 180.0);
    let pitch = frame.head.pitch * (PI / 180.0);
    let cy = yaw.cos();
    let cp = pitch.cos();
    let narrow = 1.0 - (1.0 - cy.abs()) * BODY_TURN;
    let denom = 1.0 - (PI / 6.0).cos();
    let body_sy = (1.0 - (1.0 - cp) * PITCH_SQUASH / denom).clamp(0.85, 1.0);
    let body_m = base.then_scale_about(narrow, body_sy, pivot.0, pivot.1);

    paint_body(window, body_m, shape, tier, frame.ink.body, frame.ink.eye, frame.motion.sat_ty);

    let paint_hat = |w: &mut Window| {
        paint_outfit(
            w,
            body_m,
            hat_art(outfit.hat),
            hat_anchor(shape),
            yaw.sin() * HAT_SHIFT,
            pitch.sin() * HAT_SHIFT_Y,
            1.0,
            1.0,
        );
    };

    if cy <= 0.05 {
        paint_hat(window);
        return;
    }

    let eyes = &frame.eyes;
    let body_half = shape.halo.2 * BODY_RADIUS * narrow;
    let eye_half = (shape.eyes.gap * 0.5 + EYE_RX * 1.3) * shape.eyes.scale * tier.eye_boost * EYE_SIZE;
    let max_x = (body_half - eye_half).max(0.0);
    let face_x = (yaw.sin() * FACE_DEPTH + eyes.look_x).clamp(-max_x, max_x) - eyes.look_x;
    let max_y = shape.halo.2 * 0.45;
    let face_y = (-pitch.sin() * FACE_DEPTH_Y + eyes.look_y).clamp(-max_y, max_y) - eyes.look_y;
    let face_sx = 0.55 + 0.45 * cy;
    let face_sy = cp.max(0.3);

    paint_outfit(
        window,
        base.then_translate(face_x * NECK_FOLLOW, face_y * NECK_FOLLOW),
        neck_art(outfit.neck),
        neck_anchor(shape),
        0.0,
        0.0,
        face_sx,
        face_sy,
    );

    let face_m = base
        .then_translate(face_x, face_y)
        .then_scale_about(face_sx, face_sy, shape.eyes.x, shape.eyes.y);
    paint_eyes(window, face_m, shape, tier, eyes, frame.ink.eye);
    if let Some(sxf) = frame.motion.sweat {
        paint_sweat(window, face_m, shape, sxf, frame.ink.eye);
    }
    paint_hat(window);
}

fn paint_body(window: &mut Window, mat: Mat2D, shape: &Shape, tier: SizeTier, body: u32, eye: u32, sat_ty: f32) {
    let body_c: Hsla = rgb(body).into();
    if let Some(p) = fill_path(&parse_cached(shape.body), mat) {
        window.paint_path(p, body_c);
    }
    if let Some(sat) = shape.satellite {
        if let Some(p) = fill_path(&parse_cached(sat), mat.then_translate(0.0, sat_ty)) {
            window.paint_path(p, body_c);
        }
    }
    if !tier.shine {
        return;
    }
    let shine_c = color_alpha(eye, SHINE_ALPHA);
    match shape.shine {
        Shine::Stroke { d, width } => {
            if let Some(p) = stroke_path(&parse_cached(d), width, mat) {
                window.paint_path(p, shine_c);
            }
        }
        Shine::Fill { d } => {
            if let Some(p) = fill_path(&parse_cached(d), mat) {
                window.paint_path(p, shine_c);
            }
        }
    }
}

fn paint_eyes(window: &mut Window, mat: Mat2D, shape: &Shape, tier: SizeTier, eyes: &EyeFrame, eye_hex: u32) {
    let e = &shape.eyes;
    let es = e.scale * tier.eye_boost * EYE_SIZE;
    let g = e.gap * 0.5;
    let pose = eyes.pose;
    let pair_m = mat
        .then_translate(eyes.look_x + e.x, e.y + eyes.look_y)
        .then_scale(es, es)
        .then_translate(pose.tx, pose.ty + eyes.dy)
        .then_scale(pose.sx, pose.sy);
    let sw = EYE_STROKE * tier.stroke_boost;
    paint_one_eye(window, pair_m.then_translate(-g, 0.0), &eyes.left, 1.0, eyes.blink_sy, eyes.group_alpha, eye_hex, sw, true);
    paint_one_eye(window, pair_m.then_translate(g, 0.0), &eyes.right, -1.0, eyes.blink_sy, eyes.group_alpha, eye_hex, sw, false);
}

#[allow(clippy::too_many_arguments)]
fn paint_one_eye(
    window: &mut Window,
    mat: Mat2D,
    eye: &EyeDraw,
    inner: f32,
    blink_sy: f32,
    group: f32,
    eye_hex: u32,
    stroke_w: f32,
    left: bool,
) {
    let em = mat.then_scale(eye.spec.scale, eye.spec.scale);
    let oval_a = eye.oval_alpha * group;
    if oval_a > 0.01 {
        let bm = em.then_scale(1.0, blink_sy);
        if let Some(p) = eye_oval_path(EYE_RX, EYE_RY, eye.spec, inner, bm) {
            window.paint_path(p, color_alpha(eye_hex, oval_a));
        }
    }
    let glyphs = [
        (0, EYE_CLOSED),
        (1, EYE_HAPPY),
        (2, if left { EYE_ERROR_L } else { EYE_ERROR_R }),
        (3, EYE_CROSS),
    ];
    for (idx, d) in glyphs {
        let a = eye.glyph_alpha[idx] * group;
        if a > 0.01 {
            if let Some(p) = stroke_path(&parse_cached(d), stroke_w, em) {
                window.paint_path(p, color_alpha(eye_hex, a));
            }
        }
    }
}

#[allow(clippy::too_many_arguments)]
fn paint_outfit(
    window: &mut Window,
    base: Mat2D,
    layers: &[OutfitLayer],
    at: Anchor,
    dx: f32,
    dy: f32,
    sx: f32,
    sy: f32,
) {
    if layers.is_empty() {
        return;
    }
    let m = base.then_translate(at.x + dx, at.y + dy).then_scale(at.scale * sx, at.scale * sy);
    for l in layers {
        let c: Hsla = rgb(l.color).into();
        let segs = parse_cached(l.d);
        let built = if l.stroke > 0.0 { stroke_path(&segs, l.stroke, m) } else { fill_path(&segs, m) };
        if let Some(p) = built {
            window.paint_path(p, c);
        }
    }
}
