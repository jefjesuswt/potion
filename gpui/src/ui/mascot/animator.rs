//! Per-instance mascot animator: desync (tempo/phase), state transitions, life scheduler, active
//! fidget, and CSS-like retargetable tweens (glance 260 ms, eye pose 280 ms, face 180 ms, glyphs 140 ms,
//! body fill 450 ms). Mirrors Compose `MascotAnimator.kt`.
use super::expression::{face_of, lerp_face, Expression, EyeGlyph, EyeSpec, FaceSpec};
use super::fidget::Fidget;
use super::keyframes::{mix_f32, Desync, Ease, Tween, Xf};
use super::life::{MascotLife, SeededRng};
use super::spec::{ui, EyePose, MascotState, PaletteColor, SizeTier};
use super::states::{sample_motion, state_spec, MotionSample};
use super::svg::lerp_rgb;

const LOOK_YAW: f32 = 30.0;
const LOOK_PITCH: f32 = 22.0;
pub const GLANCE_X: f32 = 4.5;
pub const GLANCE_Y: f32 = 3.2;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct MascotInput<'a> {
    pub color: &'a PaletteColor,
    pub state: MascotState,
    pub tier: SizeTier,
    pub dark: bool,
    pub reduced_motion: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MascotInk {
    pub body: u32,
    pub fill: u32,
    pub eye: u32,
}

#[derive(Debug, Clone, Copy)]
pub struct EyeDraw {
    pub spec: EyeSpec,
    pub oval_alpha: f32,
    /// Alpha per [`EyeGlyph`] in `[Closed, Happy, Squeezed, Cross]` order.
    pub glyph_alpha: [f32; 4],
}

#[derive(Debug, Clone, Copy)]
pub struct EyeFrame {
    pub look_x: f32,
    pub look_y: f32,
    pub pose: EyePose,
    pub blink_sy: f32,
    pub left: EyeDraw,
    pub right: EyeDraw,
    pub dy: f32,
    pub group_alpha: f32,
}

#[derive(Debug, Clone, Copy)]
pub struct HeadFrame {
    pub xf: Xf,
    pub yaw: f32,
    pub pitch: f32,
}

#[derive(Debug, Clone)]
pub struct MascotFrame {
    pub motion: MotionSample,
    pub eyes: EyeFrame,
    pub ink: MascotInk,
    pub head: HeadFrame,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct PrevInput {
    color_id: &'static str,
    state: MascotState,
    dark: bool,
    reduced_motion: bool,
}

#[derive(Debug, Clone, Copy)]
struct ActiveFidget {
    kind: Fidget,
    start_ms: f64,
    dir: f32,
}

pub struct MascotAnimator {
    pub clock: Desync,
    life: MascotLife,
    mount_ms: Option<f64>,
    state_start_ms: f64,
    prev: Option<PrevInput>,
    fidget: Option<ActiveFidget>,
    look_x: Tween<f32>,
    look_y: Tween<f32>,
    pose: Tween<EyePose>,
    face: Tween<FaceSpec>,
    sleep_yaw: Tween<f32>,
    sleep_roll: Tween<f32>,
    left_oval: Tween<f32>,
    right_oval: Tween<f32>,
    left_glyph: [Tween<f32>; 4],
    right_glyph: [Tween<f32>; 4],
    body_rgb: Tween<u32>,
}

impl MascotAnimator {
    #[cfg(test)]
    pub fn with_seed(seed: u64) -> Self {
        let mut rng = SeededRng::new(seed);
        Self::from_rng(&mut rng)
    }

    pub fn for_key(key: &str) -> Self {
        let mut rng = SeededRng::from_key(key);
        Self::from_rng(&mut rng)
    }

    fn from_rng(rng: &mut SeededRng) -> Self {
        let clock = Desync {
            tempo: 0.9 + rng.next_f32() * 0.2,
            phase: rng.next_f32(),
        };
        let life_seed = rng.next_u64();
        let neutral = face_of(Expression::Neutral);
        Self {
            clock,
            life: MascotLife::new(SeededRng::new(life_seed)),
            mount_ms: None,
            state_start_ms: 0.0,
            prev: None,
            fidget: None,
            look_x: Tween::new(260, Ease::Settle, 0.0),
            look_y: Tween::new(260, Ease::Settle, 0.0),
            pose: Tween::new(280, Ease::Settle, EyePose::NEUTRAL),
            face: Tween::new(180, Ease::Settle, neutral),
            sleep_yaw: Tween::new(900, Ease::InOut, 0.0),
            sleep_roll: Tween::new(900, Ease::InOut, 0.0),
            left_oval: Tween::new(140, Ease::Css, 1.0),
            right_oval: Tween::new(140, Ease::Css, 1.0),
            left_glyph: std::array::from_fn(|_| Tween::new(140, Ease::Css, 0.0)),
            right_glyph: std::array::from_fn(|_| Tween::new(140, Ease::Css, 0.0)),
            body_rgb: Tween::new(450, Ease::Css, 0x23262B),
        }
    }

    pub fn frame(&mut self, now_ms: f64, input: MascotInput<'_>) -> MascotFrame {
        let mount = *self.mount_ms.get_or_insert(now_ms);
        self.update_input(input, now_ms);
        let spec = state_spec(input.state);
        self.life.tick(now_ms, input.reduced_motion);
        if let Some((kind, dir)) = self.life.take_fidget() {
            if self.fidget.is_none() && !input.reduced_motion {
                self.fidget = Some(ActiveFidget { kind, start_ms: now_ms, dir });
            }
        }
        let act = self.sample_fidget(now_ms, input);
        let target_expr = act.and_then(|(_, e)| e).unwrap_or(spec.expression);
        self.apply_face(target_expr, now_ms, input.reduced_motion);

        self.look_x.retarget(self.life.look_x, now_ms, input.reduced_motion, mix_f32);
        self.look_y.retarget(self.life.look_y, now_ms, input.reduced_motion, mix_f32);
        self.sleep_yaw.retarget(self.life.sleep_yaw, now_ms, input.reduced_motion, mix_f32);
        self.sleep_roll.retarget(self.life.sleep_roll, now_ms, input.reduced_motion, mix_f32);
        let lx = self.look_x.value_at(now_ms, mix_f32);
        let ly = self.look_y.value_at(now_ms, mix_f32);

        let elapsed = (now_ms - self.state_start_ms).max(0.0) as f32;
        let since_mount = (now_ms - mount).max(0.0) as f32;
        let motion = sample_motion(input.state, elapsed, since_mount, self.clock, input.tier, input.reduced_motion);

        let f = self.face.value_at(now_ms, lerp_face);
        let eyes = EyeFrame {
            look_x: lx * GLANCE_X,
            look_y: ly * GLANCE_Y,
            pose: self.pose.value_at(now_ms, lerp_pose),
            blink_sy: self.life.blink_scale_y(now_ms),
            left: EyeDraw {
                spec: f.left,
                oval_alpha: self.left_oval.value_at(now_ms, mix_f32),
                glyph_alpha: std::array::from_fn(|i| self.left_glyph[i].value_at(now_ms, mix_f32)),
            },
            right: EyeDraw {
                spec: f.right,
                oval_alpha: self.right_oval.value_at(now_ms, mix_f32),
                glyph_alpha: std::array::from_fn(|i| self.right_glyph[i].value_at(now_ms, mix_f32)),
            },
            dy: f.dy,
            group_alpha: if input.state == MascotState::Stopped { 0.85 } else { 1.0 },
        };

        let mut act_xf = act.map_or(Xf::IDENTITY, |(xf, _)| xf);
        if input.state == MascotState::Sleeping && !input.reduced_motion {
            act_xf.r += self.sleep_roll.value_at(now_ms, mix_f32) * input.tier.amp;
        }
        let head_moves = !input.reduced_motion;
        let sleep_y = if input.state == MascotState::Sleeping && head_moves {
            self.sleep_yaw.value_at(now_ms, mix_f32) * input.tier.amp
        } else {
            0.0
        };
        let head = HeadFrame {
            xf: act_xf,
            yaw: motion.yaw + act_xf.yaw + sleep_y + if head_moves { lx * LOOK_YAW } else { 0.0 },
            pitch: motion.pitch + act_xf.pitch - if head_moves { ly * LOOK_PITCH } else { 0.0 },
        };
        let fill = input.color.fill(input.dark);
        let ink = MascotInk {
            body: self.body_rgb.value_at(now_ms, lerp_rgb),
            fill,
            eye: input.color.eye(input.dark),
        };
        MascotFrame { motion, eyes, ink, head }
    }

    fn sample_fidget(&mut self, now_ms: f64, input: MascotInput<'_>) -> Option<(Xf, Option<Expression>)> {
        let f = self.fidget?;
        let sample = f.kind.sample((now_ms - f.start_ms) as f32, f.dir, input.tier.amp_a);
        if sample.is_none() {
            self.fidget = None;
            return None;
        }
        sample.map(|(xf, expr)| if input.reduced_motion { (Xf::IDENTITY, expr) } else { (xf, expr) })
    }

    fn apply_face(&mut self, expr: Expression, now_ms: f64, snap: bool) {
        let spec = face_of(expr);
        self.face.retarget(spec, now_ms, snap, lerp_face);
        self.left_oval.retarget(if spec.left.glyph.is_none() { 1.0 } else { 0.0 }, now_ms, snap, mix_f32);
        self.right_oval.retarget(if spec.right.glyph.is_none() { 1.0 } else { 0.0 }, now_ms, snap, mix_f32);
        for (i, g) in EyeGlyph::ALL.into_iter().enumerate() {
            self.left_glyph[i].retarget(if spec.left.glyph == Some(g) { 1.0 } else { 0.0 }, now_ms, snap, mix_f32);
            self.right_glyph[i].retarget(if spec.right.glyph == Some(g) { 1.0 } else { 0.0 }, now_ms, snap, mix_f32);
        }
    }

    fn update_input(&mut self, input: MascotInput<'_>, now_ms: f64) {
        let next = PrevInput {
            color_id: input.color.id,
            state: input.state,
            dark: input.dark,
            reduced_motion: input.reduced_motion,
        };
        if self.prev == Some(next) {
            return;
        }
        let prev = self.prev.replace(next);
        let first = prev.is_none();
        let snap = first || input.reduced_motion;
        let spec = state_spec(input.state);

        if prev.is_none_or(|p| p.state != input.state) {
            self.state_start_ms = now_ms;
            self.fidget = None;
            self.life.enter(input.state, now_ms);
        }
        if input.reduced_motion && prev.is_some_and(|p| !p.reduced_motion) {
            self.life.stop_glancing();
            self.fidget = None;
        }
        self.pose.retarget(spec.pose, now_ms, snap, lerp_pose);
        let fill = input.color.fill(input.dark);
        let drained = if spec.desaturate > 0.0 {
            lerp_rgb(fill, ui::stop_gray(input.dark), spec.desaturate)
        } else {
            fill
        };
        let dark_changed = prev.is_some_and(|p| p.dark != input.dark);
        self.body_rgb.retarget(drained, now_ms, snap || dark_changed, lerp_rgb);
    }
}

fn lerp_pose(a: EyePose, b: EyePose, t: f32) -> EyePose {
    EyePose {
        tx: mix_f32(a.tx, b.tx, t),
        ty: mix_f32(a.ty, b.ty, t),
        sx: mix_f32(a.sx, b.sx, t),
        sy: mix_f32(a.sy, b.sy, t),
    }
}
