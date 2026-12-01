//! Pure animation math: cubic-bezier easing, keyframe sampling, layer stacks, desync and retargetable tweens.
//! Mirrors Compose `Keyframes.kt` and `Tween.kt` (PORTING.md §Easings & §Animations).

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Ease {
    InOut,
    Out,
    In,
    BackOut,
    #[cfg_attr(not(test), allow(dead_code))]
    Linear,
    /// CSS transition curve for eye pose / glance: cubic-bezier(0.3, 0.7, 0.4, 1.0).
    Settle,
    /// CSS default `ease` for fades and body colour transitions: cubic-bezier(0.25, 0.1, 0.25, 1.0).
    Css,
}

impl Ease {
    pub fn eval(self, t: f32) -> f32 {
        let t = t.clamp(0.0, 1.0);
        if t <= 0.0 {
            return 0.0;
        }
        if t >= 1.0 {
            return 1.0;
        }
        match self {
            Self::Linear => t,
            Self::InOut => cubic_bezier(0.45, 0.0, 0.55, 1.0, t),
            Self::Out => cubic_bezier(0.22, 0.8, 0.3, 1.0, t),
            Self::In => cubic_bezier(0.55, 0.0, 0.85, 0.35, t),
            Self::BackOut => cubic_bezier(0.34, 1.56, 0.64, 1.0, t),
            Self::Settle => cubic_bezier(0.3, 0.7, 0.4, 1.0, t),
            Self::Css => cubic_bezier(0.25, 0.1, 0.25, 1.0, t),
        }
    }
}

/// Evaluates CSS `cubic-bezier(x1, y1, x2, y2)` at progress `x ∈ [0, 1]`.
pub fn cubic_bezier(x1: f32, y1: f32, x2: f32, y2: f32, x: f32) -> f32 {
    let sample = |a: f32, b: f32, u: f32| {
        let inv = 1.0 - u;
        3.0 * inv * inv * u * a + 3.0 * inv * u * u * b + u * u * u
    };
    let deriv = |a: f32, b: f32, u: f32| {
        let inv = 1.0 - u;
        3.0 * inv * inv * a + 6.0 * inv * u * (b - a) + 3.0 * u * u * (1.0 - b)
    };
    let mut u = x;
    for _ in 0..6 {
        let err = sample(x1, x2, u) - x;
        if err.abs() < 1e-5 {
            return sample(y1, y2, u);
        }
        let d = deriv(x1, x2, u);
        if d.abs() < 1e-6 {
            break;
        }
        u = (u - err / d).clamp(0.0, 1.0);
    }
    let (mut lo, mut hi) = (0.0f32, 1.0f32);
    for _ in 0..14 {
        let mid = 0.5 * (lo + hi);
        if sample(x1, x2, mid) < x {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    sample(y1, y2, 0.5 * (lo + hi))
}

/// Which size-tier amplitude scales an animation: `Idle` (`amp`) or `Attention` (`amp_a`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AmpKind {
    Idle,
    Attention,
}

/// Sampled transform + opacity in 100×100 viewBox units and degrees.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Xf {
    pub tx: f32,
    pub ty: f32,
    pub r: f32,
    pub sx: f32,
    pub sy: f32,
    pub o: f32,
    /// Horizontal head turn (degrees): 0 = front, negative = looking left.
    pub yaw: f32,
    /// Vertical head pitch (degrees): positive = looking up, negative = down.
    pub pitch: f32,
}

impl Xf {
    pub const IDENTITY: Self = Self { tx: 0.0, ty: 0.0, r: 0.0, sx: 1.0, sy: 1.0, o: 1.0, yaw: 0.0, pitch: 0.0 };

    pub const fn with_opacity(mut self, o: f32) -> Self {
        self.o = o;
        self
    }
}

/// One keyframe at progress `t ∈ [0, 1]`. `ease` overrides the animation's easing for the segment starting here.
#[derive(Debug, Clone, Copy)]
pub struct Keyframe {
    pub t: f32,
    pub tx: f32,
    pub ty: f32,
    pub r: f32,
    pub sx: f32,
    pub sy: f32,
    pub o: Option<f32>,
    pub ease: Option<Ease>,
    pub yaw: f32,
    pub pitch: f32,
}

impl Keyframe {
    pub const fn at(t: f32) -> Self {
        Self {
            t,
            tx: 0.0,
            ty: 0.0,
            r: 0.0,
            sx: 1.0,
            sy: 1.0,
            o: None,
            ease: None,
            yaw: 0.0,
            pitch: 0.0,
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct Anim {
    pub duration_ms: u32,
    pub ease: Ease,
    pub looping: bool,
    pub amp: Option<AmpKind>,
    pub touches_transform: bool,
    pub touches_opacity: bool,
    pub frames: &'static [Keyframe],
}

impl Anim {
    /// Samples this animation at `t ∈ [0, 1]` scaled by `amp`.
    pub fn sample(&self, t: f32, amp: f32) -> Xf {
        let fs = self.frames;
        let mut i = 0;
        while i + 2 < fs.len() && t > fs[i + 1].t {
            i += 1;
        }
        let a = fs[i];
        let b = fs[i + 1];
        let span = b.t - a.t;
        let p = if span <= 0.0 { 1.0 } else { ((t - a.t) / span).clamp(0.0, 1.0) };
        let e = a.ease.unwrap_or(self.ease).eval(p);
        let mix = |x: f32, y: f32| x + (y - x) * e;
        let len = |v: f32| v * amp;
        let sc = |v: f32| 1.0 + (v - 1.0) * amp;
        Xf {
            tx: len(mix(a.tx, b.tx)),
            ty: len(mix(a.ty, b.ty)),
            r: len(mix(a.r, b.r)),
            sx: sc(mix(a.sx, b.sx)),
            sy: sc(mix(a.sy, b.sy)),
            o: match (a.o, b.o) {
                (Some(ao), Some(bo)) => mix(ao, bo),
                _ => 1.0,
            },
            yaw: len(mix(a.yaw, b.yaw)),
            pitch: len(mix(a.pitch, b.pitch)),
        }
    }
}

/// Per-instance desynchronisation: loops scale duration by `tempo` and offset start by `-phase * dur`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Desync {
    pub tempo: f32,
    pub phase: f32,
}

/// One animation entry on a layer or overlay (`name` or `name@delay_ms`).
#[derive(Debug, Clone, Copy)]
pub struct Play {
    pub anim: &'static Anim,
    pub delay_ms: u32,
}

impl Play {
    pub const fn now(anim: &'static Anim) -> Self {
        Self { anim, delay_ms: 0 }
    }

    pub const fn delayed(anim: &'static Anim, delay_ms: u32) -> Self {
        Self { anim, delay_ms }
    }

    pub fn sample_at(&self, elapsed_ms: f32, clock: Desync, amp: f32, stagger_ms: f32) -> Option<Xf> {
        if self.anim.looping {
            let dur = self.anim.duration_ms as f32 * clock.tempo;
            let phased = self.delay_ms == 0;
            let delay = if phased { stagger_ms - dur * clock.phase } else { self.delay_ms as f32 + stagger_ms };
            let local = elapsed_ms - delay;
            if local < 0.0 {
                return None;
            }
            let t = (local.rem_euclid(dur)) / dur;
            Some(self.anim.sample(t, amp))
        } else {
            let local = elapsed_ms - (self.delay_ms as f32 + stagger_ms);
            let t = (local / self.anim.duration_ms as f32).clamp(0.0, 1.0);
            Some(self.anim.sample(t, amp))
        }
    }
}

/// Samples a stack of animations on one layer; the last active animation wins per property (CSS semantics).
pub fn sample_stack(
    plays: &[Play],
    elapsed_ms: f32,
    clock: Desync,
    amp_of: impl Fn(Option<AmpKind>) -> f32,
    base: Xf,
    stagger_ms: f32,
) -> Xf {
    let mut transform: Option<Xf> = None;
    let mut opacity: Option<f32> = None;
    for play in plays {
        let Some(s) = play.sample_at(elapsed_ms, clock, amp_of(play.anim.amp), stagger_ms) else {
            continue;
        };
        if play.anim.touches_transform {
            transform = Some(s);
        }
        if play.anim.touches_opacity {
            opacity = Some(s.o);
        }
    }
    transform.unwrap_or(base).with_opacity(opacity.unwrap_or(base.o))
}

/// Retargetable CSS-like transition on the mascot's clock.
#[derive(Debug, Clone)]
pub struct Tween<T: Copy + PartialEq> {
    duration_ms: f32,
    ease: Ease,
    from: T,
    to: T,
    start_ms: f64,
}

impl<T: Copy + PartialEq> Tween<T> {
    pub fn new(duration_ms: u32, ease: Ease, initial: T) -> Self {
        Self {
            duration_ms: duration_ms as f32,
            ease,
            from: initial,
            to: initial,
            start_ms: 0.0,
        }
    }

    pub fn retarget(&mut self, target: T, now_ms: f64, snap: bool, mix: impl Fn(T, T, f32) -> T) {
        if target == self.to && !snap {
            return;
        }
        self.from = if snap { target } else { self.value_at(now_ms, mix) };
        self.to = target;
        self.start_ms = now_ms;
    }

    pub fn value_at(&mut self, now_ms: f64, mix: impl Fn(T, T, f32) -> T) -> T {
        if self.from == self.to {
            return self.to;
        }
        let p = ((now_ms - self.start_ms) as f32 / self.duration_ms).clamp(0.0, 1.0);
        if p >= 1.0 {
            self.from = self.to;
            return self.to;
        }
        mix(self.from, self.to, self.ease.eval(p))
    }
}

pub fn mix_f32(a: f32, b: f32, t: f32) -> f32 {
    a + (b - a) * t
}
