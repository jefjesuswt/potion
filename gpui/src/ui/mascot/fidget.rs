//! The 6 varied idle fidgets from `docs/features/mascotas-animadas.md` (each strictly < 1.2 s per ADR 0043).
use super::anims;
use super::expression::Expression;
use super::keyframes::{Anim, Xf};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Fidget {
    LookAround,
    Bounce,
    Nod,
    Yawn,
    Stretch,
    GlanceNeighbor,
}

impl Fidget {
    pub const ALL: [Self; 6] = [
        Self::LookAround,
        Self::Bounce,
        Self::Nod,
        Self::Yawn,
        Self::Stretch,
        Self::GlanceNeighbor,
    ];

    pub fn anim(self) -> &'static Anim {
        match self {
            Self::LookAround => &anims::FIDGET_LOOK_AROUND,
            Self::Bounce => &anims::FIDGET_BOUNCE,
            Self::Nod => &anims::FIDGET_NOD,
            Self::Yawn => &anims::FIDGET_YAWN,
            Self::Stretch => &anims::FIDGET_STRETCH,
            Self::GlanceNeighbor => &anims::FIDGET_GLANCE_NEIGHBOR,
        }
    }

    pub fn expression(self, elapsed_ms: f32) -> Option<Expression> {
        match self {
            Self::LookAround if elapsed_ms < 360.0 => Some(Expression::Surprised),
            Self::Bounce if elapsed_ms < 980.0 => Some(Expression::Happy),
            Self::Yawn if (180.0..920.0).contains(&elapsed_ms) => Some(Expression::Sleepy),
            _ => None,
        }
    }

    /// Samples this fidget at `elapsed_ms` since start, mirrored by `dir` (+1 or -1). None when finished.
    pub fn sample(self, elapsed_ms: f32, dir: f32, amp: f32) -> Option<(Xf, Option<Expression>)> {
        let a = self.anim();
        let dur = a.duration_ms as f32;
        if elapsed_ms < 0.0 || elapsed_ms > dur {
            return None;
        }
        let raw = a.sample(elapsed_ms / dur, amp);
        let xf = Xf {
            tx: raw.tx * dir,
            r: raw.r * dir,
            yaw: raw.yaw * dir,
            pitch: if self == Self::GlanceNeighbor { raw.pitch * dir } else { raw.pitch },
            ..raw
        };
        Some((xf, self.expression(elapsed_ms)))
    }
}
