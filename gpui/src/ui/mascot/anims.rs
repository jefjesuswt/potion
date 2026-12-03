//! Keyframe catalogue from `design/mascots/PORTING.md`, Compose `MascotAnims.kt`, the three live
//! activity states (`Thinking`, `Writing`, `Working`), and the 6 idle fidgets (< 1.2 s each, ADR 0043).
use super::keyframes::{AmpKind, Anim, Ease, Keyframe};

macro_rules! kf {
    ($t:expr $(, $field:ident : $val:expr )* $(,)?) => {
        const {
            #[allow(unused_mut)]
            let mut k = Keyframe::at($t);
            $( k.$field = $val; )*
            k
        }
    };
}

macro_rules! kfs {
    ($t:expr, s: $s:expr $(, $field:ident : $val:expr )* $(,)?) => {
        const {
            #[allow(unused_mut)]
            let mut k = Keyframe::at($t);
            k.sx = $s;
            k.sy = $s;
            $( k.$field = $val; )*
            k
        }
    };
}

const fn anim(
    duration_ms: u32,
    ease: Ease,
    looping: bool,
    amp: Option<AmpKind>,
    touches_transform: bool,
    touches_opacity: bool,
    frames: &'static [Keyframe],
) -> Anim {
    Anim { duration_ms, ease, looping, amp, touches_transform, touches_opacity, frames }
}

// --- PORTING.md & Compose core loops / one-shots ---

pub static BOB: Anim = anim(3400, Ease::InOut, true, Some(AmpKind::Idle), true, false, &[
    kf!(0.0, ty: 0.0), kf!(0.5, ty: -2.4), kf!(1.0, ty: 0.0),
]);

pub static BREATHE: Anim = anim(4200, Ease::InOut, true, Some(AmpKind::Idle), true, false, &[
    kf!(0.0, sx: 1.0, sy: 1.0), kf!(0.5, sx: 0.985, sy: 1.03), kf!(1.0, sx: 1.0, sy: 1.0),
]);

pub static SWAY: Anim = anim(5600, Ease::InOut, true, Some(AmpKind::Idle), true, false, &[
    kf!(0.0, r: -3.0), kf!(0.5, r: 3.0), kf!(1.0, r: -3.0),
]);

pub static TURN: Anim = anim(6800, Ease::InOut, true, Some(AmpKind::Idle), true, false, &[
    kf!(0.0, yaw: -14.0), kf!(0.5, yaw: 14.0), kf!(1.0, yaw: -14.0),
]);

pub static TURN_LEFT: Anim = anim(5200, Ease::InOut, true, Some(AmpKind::Idle), true, false, &[
    kf!(0.0, yaw: -30.0), kf!(0.5, yaw: -20.0), kf!(1.0, yaw: -30.0),
]);

pub static TURN_DOZE: Anim = anim(9000, Ease::InOut, true, Some(AmpKind::Idle), true, false, &[
    kf!(0.0, yaw: -7.0), kf!(0.5, yaw: 7.0), kf!(1.0, yaw: -7.0),
]);

pub static DOZE: Anim = anim(5600, Ease::InOut, true, Some(AmpKind::Idle), true, false, &[
    kf!(0.0, sx: 1.0, sy: 1.0), kf!(0.5, sx: 1.02, sy: 0.97), kf!(1.0, sx: 1.0, sy: 1.0),
]);

pub static BUSY_BOB: Anim = anim(820, Ease::InOut, true, Some(AmpKind::Idle), true, false, &[
    kf!(0.0, ty: 0.0), kf!(0.5, ty: -3.2), kf!(1.0, ty: 0.0),
]);

pub static BUSY_SQUASH: Anim = anim(820, Ease::InOut, true, Some(AmpKind::Idle), true, false, &[
    kf!(0.0, sx: 1.03, sy: 0.965), kf!(0.5, sx: 0.985, sy: 1.025), kf!(1.0, sx: 1.03, sy: 0.965),
]);

pub static ATTN_HOP: Anim = anim(1800, Ease::InOut, true, Some(AmpKind::Attention), true, false, &[
    kf!(0.0, ty: 0.0, ease: Some(Ease::Out)),
    kf!(0.1, ty: -9.0, ease: Some(Ease::In)),
    kf!(0.2, ty: 0.0, ease: Some(Ease::Out)),
    kf!(0.28, ty: -4.5, ease: Some(Ease::In)),
    kf!(0.36, ty: 0.0),
    kf!(1.0, ty: 0.0),
]);

pub static ATTN_SQUASH: Anim = anim(1800, Ease::InOut, true, Some(AmpKind::Attention), true, false, &[
    kf!(0.0, sx: 1.0, sy: 1.0),
    kf!(0.1, sx: 0.95, sy: 1.06),
    kf!(0.2, sx: 1.08, sy: 0.92),
    kf!(0.24, sx: 1.0, sy: 1.0),
    kf!(0.28, sx: 0.98, sy: 1.03),
    kf!(0.36, sx: 1.05, sy: 0.95),
    kf!(0.42, sx: 1.0, sy: 1.0),
    kf!(1.0, sx: 1.0, sy: 1.0),
]);

pub static SHAKE: Anim = anim(560, Ease::InOut, false, Some(AmpKind::Attention), true, false, &[
    kf!(0.0, tx: 0.0), kf!(0.14, tx: -4.5), kf!(0.3, tx: 4.5),
    kf!(0.46, tx: -3.5), kf!(0.62, tx: 2.5), kf!(0.8, tx: -1.2), kf!(1.0, tx: 0.0),
]);

pub static HOP: Anim = anim(760, Ease::InOut, false, Some(AmpKind::Attention), true, false, &[
    kf!(0.0, ty: 0.0),
    kf!(0.12, ty: 0.0, ease: Some(Ease::Out)),
    kf!(0.42, ty: -12.0, ease: Some(Ease::In)),
    kf!(0.7, ty: 0.0, ease: Some(Ease::Out)),
    kf!(0.84, ty: -2.5, ease: Some(Ease::In)),
    kf!(1.0, ty: 0.0),
]);

pub static HOP_SQUASH: Anim = anim(760, Ease::InOut, false, Some(AmpKind::Attention), true, false, &[
    kf!(0.0, sx: 1.0, sy: 1.0),
    kf!(0.12, sx: 1.09, sy: 0.9),
    kf!(0.3, sx: 0.94, sy: 1.08),
    kf!(0.6, sx: 1.0, sy: 1.0),
    kf!(0.72, sx: 1.08, sy: 0.91),
    kf!(0.86, sx: 0.98, sy: 1.02),
    kf!(1.0, sx: 1.0, sy: 1.0),
]);

pub static BLINK: Anim = anim(150, Ease::InOut, false, None, true, false, &[
    kf!(0.0, sy: 1.0), kf!(0.45, sy: 0.08), kf!(0.6, sy: 0.08), kf!(1.0, sy: 1.0),
]);

pub static BLINK_SLOW: Anim = anim(440, Ease::InOut, false, None, true, false, &[
    kf!(0.0, sy: 1.0), kf!(0.35, sy: 0.06), kf!(0.65, sy: 0.06), kf!(1.0, sy: 1.0),
]);

pub static SAT: Anim = anim(2600, Ease::InOut, true, Some(AmpKind::Idle), true, false, &[
    kf!(0.0, ty: 0.0), kf!(0.5, ty: -3.5), kf!(1.0, ty: 0.0),
]);

// --- Overlays ---

pub static HALO: Anim = anim(1800, Ease::Out, true, None, true, true, &[
    kfs!(0.0, s: 0.82, o: Some(0.55)),
    kfs!(0.7, s: 1.16, o: Some(0.0)),
    kfs!(1.0, s: 1.16, o: Some(0.0)),
]);

pub static RISE: Anim = anim(1500, Ease::Out, true, None, true, true, &[
    kfs!(0.0, s: 0.3, ty: 0.0, o: Some(0.0)),
    kfs!(0.15, s: 1.0, ty: -2.0, o: Some(0.9)),
    kfs!(0.6, s: 0.9, tx: 1.5, ty: -12.0, o: Some(0.7)),
    kfs!(1.0, s: 0.6, tx: -1.0, ty: -22.0, o: Some(0.0)),
]);

pub static DOT: Anim = anim(1200, Ease::InOut, true, None, true, true, &[
    kfs!(0.0, s: 0.8, o: Some(0.25)),
    kfs!(0.3, s: 1.1, o: Some(1.0)),
    kfs!(0.6, s: 0.8, o: Some(0.25)),
    kfs!(1.0, s: 0.8, o: Some(0.25)),
]);

pub static POP: Anim = anim(380, Ease::BackOut, false, None, true, true, &[
    kfs!(0.0, s: 0.0, o: Some(0.0)),
    kfs!(1.0, s: 1.0, o: Some(1.0)),
]);

pub static PULSE: Anim = anim(1800, Ease::InOut, true, None, true, false, &[
    kfs!(0.0, s: 1.0), kfs!(0.1, s: 1.18), kfs!(0.2, s: 1.0),
    kfs!(0.28, s: 1.1), kfs!(0.36, s: 1.0), kfs!(1.0, s: 1.0),
]);

pub static SWEAT: Anim = anim(2400, Ease::InOut, true, None, true, true, &[
    kf!(0.0, ty: -2.0, o: Some(0.0)),
    kf!(0.2, ty: 0.0, o: Some(0.95)),
    kf!(0.8, ty: 5.0, o: Some(0.9)),
    kf!(1.0, ty: 7.0, o: Some(0.0)),
]);

pub static SPARK: Anim = anim(900, Ease::Out, false, None, true, true, &[
    kfs!(0.0, s: 0.0, r: 0.0, o: Some(1.0)),
    kfs!(0.45, s: 1.1, r: 45.0, o: Some(1.0)),
    kfs!(1.0, s: 0.0, r: 90.0, o: Some(0.0)),
]);

// --- Activity animations (docs/features/mascotas-animadas.md) ---

/// Thinking: gentle head tilt + slow sway while pondering.
pub static THINK_SWAY: Anim = anim(3600, Ease::InOut, true, Some(AmpKind::Idle), true, false, &[
    kf!(0.0, r: 4.5, ty: 0.0),
    kf!(0.5, r: 7.5, ty: -1.8),
    kf!(1.0, r: 4.5, ty: 0.0),
]);

pub static THINK_TURN: Anim = anim(4600, Ease::InOut, true, Some(AmpKind::Idle), true, false, &[
    kf!(0.0, yaw: 10.0, pitch: 8.0),
    kf!(0.5, yaw: 18.0, pitch: 12.0),
    kf!(1.0, yaw: 10.0, pitch: 8.0),
]);

/// Writing: rhythmic small nod while streaming text.
pub static WRITE_NOD: Anim = anim(950, Ease::InOut, true, Some(AmpKind::Idle), true, false, &[
    kf!(0.0, ty: 0.0, pitch: -8.0),
    kf!(0.5, ty: -1.8, pitch: -14.0),
    kf!(1.0, ty: 0.0, pitch: -8.0),
]);

/// Working(Reading): smooth side-to-side head scan (eyes sweep even wider via MascotLife).
pub static SCAN_TURN: Anim = anim(1700, Ease::InOut, true, Some(AmpKind::Idle), true, false, &[
    kf!(0.0, yaw: -18.0, pitch: -6.0),
    kf!(0.5, yaw: 18.0, pitch: -6.0),
    kf!(1.0, yaw: -18.0, pitch: -6.0),
]);

/// Working(Editing): fast short typing bounce.
pub static TYPE_BOB: Anim = anim(420, Ease::InOut, true, Some(AmpKind::Idle), true, false, &[
    kf!(0.0, ty: 0.0, pitch: -10.0),
    kf!(0.5, ty: -2.8, pitch: -15.0),
    kf!(1.0, ty: 0.0, pitch: -10.0),
]);

pub static TYPE_SQUASH: Anim = anim(420, Ease::InOut, true, Some(AmpKind::Idle), true, false, &[
    kf!(0.0, sx: 1.035, sy: 0.96),
    kf!(0.5, sx: 0.98, sy: 1.03),
    kf!(1.0, sx: 1.035, sy: 0.96),
]);

// --- 6 Idle fidgets (< 1200 ms each, ADR 0043) ---

pub static FIDGET_LOOK_AROUND: Anim = anim(1120, Ease::InOut, false, Some(AmpKind::Attention), true, false, &[
    kf!(0.0),
    kf!(0.24, yaw: -32.0, pitch: 8.0),
    kf!(0.62, yaw: 32.0, pitch: 4.0),
    kf!(0.85, yaw: 16.0, pitch: -6.0),
    kf!(1.0),
]);

pub static FIDGET_BOUNCE: Anim = anim(1020, Ease::InOut, false, Some(AmpKind::Attention), true, false, &[
    kf!(0.0),
    kf!(0.18, ty: -9.5, sx: 0.95, sy: 1.06, ease: Some(Ease::In)),
    kf!(0.36, ty: 0.0, sx: 1.08, sy: 0.92, ease: Some(Ease::Out)),
    kf!(0.58, ty: -6.5, r: -4.0, ease: Some(Ease::In)),
    kf!(0.76, ty: 0.0, sx: 1.05, sy: 0.95),
    kf!(1.0),
]);

pub static FIDGET_NOD: Anim = anim(860, Ease::InOut, false, Some(AmpKind::Attention), true, false, &[
    kf!(0.0),
    kf!(0.22, pitch: -20.0, ty: 1.4),
    kf!(0.44, pitch: 5.0),
    kf!(0.66, pitch: -16.0, ty: 1.0),
    kf!(0.85, pitch: 3.0),
    kf!(1.0),
]);

pub static FIDGET_YAWN: Anim = anim(1140, Ease::InOut, false, Some(AmpKind::Attention), true, false, &[
    kf!(0.0),
    kf!(0.28, ty: -2.0, sx: 0.96, sy: 1.06, pitch: 12.0),
    kf!(0.62, ty: -1.0, sx: 0.97, sy: 1.05, pitch: 14.0),
    kf!(0.84, ty: 1.2, sx: 1.04, sy: 0.95, pitch: -4.0),
    kf!(1.0),
]);

pub static FIDGET_STRETCH: Anim = anim(1040, Ease::InOut, false, Some(AmpKind::Attention), true, false, &[
    kf!(0.0),
    kf!(0.16, sx: 1.06, sy: 0.93, ty: 1.2),
    kf!(0.5, sx: 0.91, sy: 1.13, ty: -3.5, pitch: 8.0),
    kf!(0.78, sx: 1.04, sy: 0.96, ty: 0.5),
    kf!(1.0),
]);

pub static FIDGET_GLANCE_NEIGHBOR: Anim = anim(1060, Ease::InOut, false, Some(AmpKind::Attention), true, false, &[
    kf!(0.0),
    kf!(0.24, yaw: 26.0, pitch: 12.0, r: 4.0),
    kf!(0.72, yaw: 26.0, pitch: 12.0, r: 4.0),
    kf!(1.0),
]);
