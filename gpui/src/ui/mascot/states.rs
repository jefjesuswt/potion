//! Per-state animation specs and pure motion sampling (`MascotStates.kt`, `MascotMotion.kt`).
use super::anims;
use super::expression::Expression;
use super::keyframes::{sample_stack, AmpKind, Anim, Desync, Play, Xf};
use super::spec::{EyePose, MascotState, Overlay, SizeTier};
use crate::state::session_activity::WorkKind;

#[derive(Debug, Clone, Copy)]
pub struct BlinkSpec {
    pub min_ms: u32,
    pub max_ms: u32,
    pub anim: &'static Anim,
    pub double_chance: f32,
}

#[derive(Debug, Clone, Copy)]
pub struct GlanceSpec {
    pub min_ms: u32,
    pub max_ms: u32,
    pub hold_min_ms: u32,
    pub hold_max_ms: u32,
}

#[derive(Debug, Clone, Copy)]
pub struct StateSpec {
    pub hop: &'static [Play],
    pub bob: &'static [Play],
    pub turn: &'static [Play],
    pub breathe: &'static [Play],
    pub expression: Expression,
    pub pose: EyePose,
    pub blink: Option<BlinkSpec>,
    pub glance: Option<GlanceSpec>,
    pub overlays: &'static [Overlay],
    pub desaturate: f32,
    pub fidgets: bool,
    pub sleeping_shift: bool,
    pub scan_eyes: bool,
}

const BLINK_IDLE: BlinkSpec = BlinkSpec { min_ms: 2200, max_ms: 5600, anim: &anims::BLINK, double_chance: 0.22 };
const BLINK_START: BlinkSpec = BlinkSpec { min_ms: 3000, max_ms: 6500, anim: &anims::BLINK_SLOW, double_chance: 0.0 };
const BLINK_RUN: BlinkSpec = BlinkSpec { min_ms: 2800, max_ms: 6500, anim: &anims::BLINK, double_chance: 0.10 };
const BLINK_ATTN: BlinkSpec = BlinkSpec { min_ms: 1600, max_ms: 3800, anim: &anims::BLINK, double_chance: 0.35 };
const BLINK_READ: BlinkSpec = BlinkSpec { min_ms: 2600, max_ms: 6000, anim: &anims::BLINK, double_chance: 0.15 };

const GLANCE_IDLE: GlanceSpec = GlanceSpec { min_ms: 3500, max_ms: 9000, hold_min_ms: 600, hold_max_ms: 1600 };
const GLANCE_DONE: GlanceSpec = GlanceSpec { min_ms: 4000, max_ms: 9000, hold_min_ms: 700, hold_max_ms: 1400 };

const P_BOB: &[Play] = &[Play::now(&anims::BOB)];
const P_BREATHE: &[Play] = &[Play::now(&anims::BREATHE)];
const P_SWAY: &[Play] = &[Play::now(&anims::SWAY)];
const P_DOZE: &[Play] = &[Play::now(&anims::DOZE)];
const P_TURN: &[Play] = &[Play::now(&anims::TURN)];
const P_TURN_LEFT: &[Play] = &[Play::now(&anims::TURN_LEFT)];
const P_TURN_DOZE: &[Play] = &[Play::now(&anims::TURN_DOZE)];
const P_BUSY_BOB: &[Play] = &[Play::now(&anims::BUSY_BOB)];
const P_BUSY_SQUASH: &[Play] = &[Play::now(&anims::BUSY_SQUASH)];
const P_ATTN_HOP: &[Play] = &[Play::now(&anims::ATTN_HOP)];
const P_ATTN_SQUASH: &[Play] = &[Play::now(&anims::ATTN_SQUASH)];
const P_SHAKE: &[Play] = &[Play::now(&anims::SHAKE)];
const P_HOP: &[Play] = &[Play::now(&anims::HOP)];
const P_DONE_BREATHE: &[Play] = &[Play::now(&anims::HOP_SQUASH), Play::delayed(&anims::BREATHE, 760)];
const P_THINK_SWAY: &[Play] = &[Play::now(&anims::THINK_SWAY)];
const P_THINK_TURN: &[Play] = &[Play::now(&anims::THINK_TURN)];
const P_WRITE_NOD: &[Play] = &[Play::now(&anims::WRITE_NOD)];
const P_SCAN_TURN: &[Play] = &[Play::now(&anims::SCAN_TURN)];
const P_TYPE_BOB: &[Play] = &[Play::now(&anims::TYPE_BOB)];
const P_TYPE_SQUASH: &[Play] = &[Play::now(&anims::TYPE_SQUASH)];

pub fn state_spec(state: MascotState) -> StateSpec {
    use Overlay::*;
    let base = StateSpec {
        hop: &[], bob: &[], turn: &[], breathe: &[],
        expression: Expression::Neutral, pose: EyePose::NEUTRAL,
        blink: None, glance: None, overlays: &[], desaturate: 0.0,
        fidgets: false, sleeping_shift: false, scan_eyes: false,
    };
    match state {
        MascotState::Idle => StateSpec {
            bob: P_BOB, turn: P_TURN, breathe: P_BREATHE,
            blink: Some(BLINK_IDLE), glance: Some(GLANCE_IDLE), fidgets: true, ..base
        },
        MascotState::Starting => StateSpec {
            bob: P_SWAY, breathe: P_DOZE,
            pose: EyePose { tx: 0.0, ty: 1.8, sx: 1.0, sy: 0.42 },
            blink: Some(BLINK_START), overlays: &[Dots], ..base
        },
        MascotState::Running => StateSpec {
            bob: P_BUSY_BOB, breathe: P_BUSY_SQUASH,
            pose: EyePose { tx: 0.0, ty: 3.4, sx: 1.0, sy: 0.86 },
            blink: Some(BLINK_RUN), overlays: &[Bubbles], ..base
        },
        MascotState::WaitingPermission => StateSpec {
            hop: P_ATTN_HOP, breathe: P_ATTN_SQUASH,
            pose: EyePose { tx: 0.0, ty: -0.5, sx: 1.16, sy: 1.16 },
            blink: Some(BLINK_ATTN), overlays: &[Halo, Alert], ..base
        },
        MascotState::Error => StateSpec {
            hop: P_SHAKE, breathe: P_BREATHE, expression: Expression::Squeezed, overlays: &[Sweat], ..base
        },
        MascotState::Stopped => StateSpec { expression: Expression::Closed, desaturate: 0.8, ..base },
        MascotState::Done => StateSpec {
            hop: P_HOP, breathe: P_DONE_BREATHE, expression: Expression::Happy,
            glance: Some(GLANCE_DONE), overlays: &[Sparkles], ..base
        },
        MascotState::Sleeping => StateSpec {
            turn: P_TURN_DOZE, breathe: P_DOZE, expression: Expression::Closed, sleeping_shift: true, ..base
        },
        MascotState::Reading => StateSpec {
            bob: P_BOB, turn: P_TURN_LEFT, breathe: P_BREATHE,
            pose: EyePose { tx: -2.5, ty: 3.0, sx: 1.0, sy: 0.9 },
            blink: Some(BLINK_READ), ..base
        },
        MascotState::Thinking => StateSpec {
            bob: P_THINK_SWAY, turn: P_THINK_TURN, breathe: P_BREATHE,
            pose: EyePose { tx: 2.2, ty: -2.8, sx: 1.0, sy: 0.96 },
            blink: Some(BLINK_IDLE), overlays: &[Dots], ..base
        },
        MascotState::Writing => StateSpec {
            bob: P_WRITE_NOD, breathe: P_BREATHE,
            pose: EyePose { tx: 0.0, ty: 3.5, sx: 1.0, sy: 0.9 },
            blink: Some(BLINK_READ), ..base
        },
        MascotState::Working(WorkKind::Reading) => StateSpec {
            bob: P_BUSY_BOB, turn: P_SCAN_TURN, breathe: P_BUSY_SQUASH,
            pose: EyePose { tx: 0.0, ty: 1.2, sx: 1.0, sy: 0.92 },
            blink: Some(BLINK_RUN), scan_eyes: true, ..base
        },
        MascotState::Working(WorkKind::Editing) => StateSpec {
            bob: P_TYPE_BOB, breathe: P_TYPE_SQUASH,
            pose: EyePose { tx: 0.0, ty: 3.4, sx: 1.0, sy: 0.88 },
            blink: Some(BLINK_RUN), ..base
        },
        MascotState::Working(WorkKind::Running) => StateSpec {
            bob: P_BUSY_BOB, breathe: P_BUSY_SQUASH, expression: Expression::Focused,
            pose: EyePose { tx: 0.0, ty: 2.6, sx: 1.0, sy: 0.9 },
            blink: Some(BLINK_RUN), overlays: &[Bubbles], ..base
        },
        MascotState::Reacting(r) => super::reactions::spec(r, StateSpec { blink: Some(BLINK_IDLE), ..base }),
    }
}

/// Sampled motion for all layers and overlays of one frame (100×100 viewBox units).
#[derive(Debug, Clone)]
pub struct MotionSample {
    pub hop: Xf,
    pub bob: Xf,
    pub breathe: Xf,
    pub yaw: f32,
    pub pitch: f32,
    pub sat_ty: f32,
    pub bubbles: [Option<Xf>; 3],
    pub dots: [Option<Xf>; 3],
    pub sparkles: [Option<Xf>; 2],
    pub alert: Option<Xf>,
    pub halo: Option<Xf>,
    pub sweat: Option<Xf>,
}

/// Reduced-motion breathing scale factor (contract State 7: softer breathing stays, no hops/fidgets).
const REDUCED_BREATHE_SCALE: f32 = 0.4;

/// Pure sampler for every layer and overlay at `elapsed_ms` since entering `state`.
pub fn sample_motion(
    state: MascotState,
    elapsed_ms: f32,
    since_mount_ms: f32,
    clock: Desync,
    tier: SizeTier,
    reduced: bool,
) -> MotionSample {
    let spec = state_spec(state);
    let has = |o: Overlay| spec.overlays.contains(&o);
    if reduced {
        let breathe = if state == MascotState::Stopped {
            Xf::IDENTITY
        } else {
            let gentle = if state == MascotState::Sleeping { P_DOZE } else { P_BREATHE };
            sample_stack(gentle, since_mount_ms, clock, |_| tier.amp * REDUCED_BREATHE_SCALE, Xf::IDENTITY, 0.0)
        };
        return MotionSample {
            hop: Xf::IDENTITY,
            bob: Xf::IDENTITY,
            breathe,
            yaw: 0.0,
            pitch: 0.0,
            sat_ty: 0.0,
            bubbles: if has(Overlay::Bubbles) {
                [Some(Xf { ty: -6.0, ..Xf::IDENTITY }), Some(Xf { ty: -13.0, ..Xf::IDENTITY }), None]
            } else {
                [None; 3]
            },
            dots: if has(Overlay::Dots) { [Some(Xf::IDENTITY.with_opacity(0.8)); 3] } else { [None; 3] },
            sparkles: [None; 2],
            alert: has(Overlay::Alert).then_some(Xf::IDENTITY),
            halo: has(Overlay::Halo).then_some(Xf::IDENTITY.with_opacity(0.35)),
            sweat: has(Overlay::Sweat).then_some(Xf::IDENTITY.with_opacity(0.9)),
        };
    }

    let amp_of = |k: Option<AmpKind>| match k {
        Some(AmpKind::Idle) => tier.amp,
        Some(AmpKind::Attention) => tier.amp_a,
        None => 1.0,
    };
    let sat_ty = if state == MascotState::Stopped {
        0.0
    } else {
        Play::now(&anims::SAT).sample_at(since_mount_ms, clock, tier.amp, 0.0).map_or(0.0, |x| x.ty)
    };
    let bob = sample_stack(spec.bob, elapsed_ms, clock, amp_of, Xf::IDENTITY, 0.0);
    let turn = sample_stack(spec.turn, elapsed_ms, clock, amp_of, Xf::IDENTITY, 0.0);
    let sample_ov = |plays: &[Play], base: Xf, stagger: f32| {
        sample_stack(plays, elapsed_ms, clock, amp_of, base, stagger)
    };
    MotionSample {
        hop: sample_stack(spec.hop, elapsed_ms, clock, amp_of, Xf::IDENTITY, 0.0),
        bob,
        breathe: sample_stack(spec.breathe, elapsed_ms, clock, amp_of, Xf::IDENTITY, 0.0),
        yaw: turn.yaw,
        pitch: bob.pitch + turn.pitch,
        sat_ty,
        bubbles: if has(Overlay::Bubbles) {
            let p = [Play::now(&anims::RISE)];
            std::array::from_fn(|i| Some(sample_ov(&p, Xf::IDENTITY, 500.0 * i as f32)))
        } else {
            [None; 3]
        },
        dots: if has(Overlay::Dots) {
            let p = [Play::now(&anims::DOT)];
            let base = Xf::IDENTITY.with_opacity(0.7);
            std::array::from_fn(|i| Some(sample_ov(&p, base, 160.0 * i as f32)))
        } else {
            [None; 3]
        },
        sparkles: if has(Overlay::Sparkles) {
            let p = [Play::now(&anims::SPARK)];
            let base = Xf::IDENTITY.with_opacity(0.0);
            std::array::from_fn(|i| Some(sample_ov(&p, base, 140.0 * i as f32)))
        } else {
            [None; 2]
        },
        alert: has(Overlay::Alert).then(|| {
            let p = [Play::now(&anims::POP), Play::delayed(&anims::PULSE, 380)];
            sample_ov(&p, Xf::IDENTITY, 0.0)
        }),
        halo: has(Overlay::Halo).then(|| {
            sample_ov(&[Play::now(&anims::HALO)], Xf::IDENTITY.with_opacity(0.35), 0.0)
        }),
        sweat: has(Overlay::Sweat).then(|| {
            sample_ov(&[Play::now(&anims::SWEAT)], Xf::IDENTITY.with_opacity(0.9), 0.0)
        }),
    }
}
