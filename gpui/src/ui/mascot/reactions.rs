//! The 7 one-off reactions of the playful mode (docs/features/ludico.md, Compose `MascotAction`), built
//! from the animations the engine already has: a short hop, nod, shake or turn with a matching face.
use super::anims;
use super::expression::Expression;
use super::keyframes::Play;
use super::spec::{EyePose, EyeVariant, Overlay, StateLook};
use super::states::StateSpec;
use serde::Deserialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Deserialize)]
pub enum MascotReaction {
    Nod,
    Jump,
    Celebrate,
    Sigh,
    Bounce,
    ShakeHead,
    Spin,
}

impl MascotReaction {
    pub fn tag(self) -> &'static str {
        match self {
            Self::Nod => "reacting:nod",
            Self::Jump => "reacting:jump",
            Self::Celebrate => "reacting:celebrate",
            Self::Sigh => "reacting:sigh",
            Self::Bounce => "reacting:bounce",
            Self::ShakeHead => "reacting:shake_head",
            Self::Spin => "reacting:spin",
        }
    }
}

const P_NOD: &[Play] = &[Play::now(&anims::FIDGET_NOD)];
const P_HOP: &[Play] = &[Play::now(&anims::HOP)];
const P_BOUNCE: &[Play] = &[Play::now(&anims::FIDGET_BOUNCE)];
const P_SHAKE: &[Play] = &[Play::now(&anims::SHAKE)];
const P_TURN: &[Play] = &[Play::now(&anims::FIDGET_LOOK_AROUND)];
const P_BREATHE: &[Play] = &[Play::now(&anims::BREATHE)];
const P_CELEBRATE: &[Play] = &[Play::now(&anims::HOP_SQUASH), Play::delayed(&anims::BREATHE, 760)];
const P_SIGH: &[Play] = &[Play::now(&anims::DOZE)];
const SIGH_POSE: EyePose = EyePose { tx: 0.0, ty: 1.8, sx: 1.0, sy: 1.0 };

/// Motion and face of a reaction, on top of a still `base`.
pub fn spec(r: MascotReaction, base: StateSpec) -> StateSpec {
    let happy = StateSpec { breathe: P_BREATHE, expression: Expression::Happy, ..base };
    match r {
        MascotReaction::Nod => StateSpec { bob: P_NOD, ..happy },
        MascotReaction::Jump => StateSpec { hop: P_HOP, ..happy },
        MascotReaction::Celebrate => StateSpec { hop: P_HOP, breathe: P_CELEBRATE, overlays: &[Overlay::Sparkles], ..happy },
        MascotReaction::Sigh => StateSpec { breathe: P_SIGH, expression: Expression::Closed, pose: SIGH_POSE, ..base },
        MascotReaction::Bounce => StateSpec { hop: P_BOUNCE, ..happy },
        MascotReaction::ShakeHead => StateSpec { hop: P_SHAKE, breathe: P_BREATHE, expression: Expression::Squeezed, ..base },
        MascotReaction::Spin => StateSpec { turn: P_TURN, ..happy },
    }
}

/// The still frame of a reaction (static previews).
pub fn look(r: MascotReaction) -> StateLook {
    let (eyes, pose, overlays): (EyeVariant, EyePose, &'static [Overlay]) = match r {
        MascotReaction::Celebrate => (EyeVariant::Happy, EyePose::NEUTRAL, &[Overlay::Sparkles]),
        MascotReaction::Sigh => (EyeVariant::Closed, SIGH_POSE, &[]),
        MascotReaction::ShakeHead => (EyeVariant::Error, EyePose::NEUTRAL, &[]),
        _ => (EyeVariant::Happy, EyePose::NEUTRAL, &[]),
    };
    StateLook { eyes, pose, overlays, desaturate: 0.0 }
}
