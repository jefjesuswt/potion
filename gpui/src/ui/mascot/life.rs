//! Deterministic seeded blink, glance, idle-fidget and sleeping-posture scheduler (`MascotLife.kt` +
//! `docs/features/mascotas-animadas.md`). Idle fidgets fire every 8–20 s and never repeat twice in a row.
use super::anims;
use super::fidget::Fidget;
use super::keyframes::Anim;
use super::spec::MascotState;
use super::states::{state_spec, StateSpec};
use std::f32::consts::TAU;

pub const FIDGET_MIN_MS: u32 = 8_000;
pub const FIDGET_MAX_MS: u32 = 20_000;
const SLEEP_SHIFT_MIN_MS: u32 = 12_000;
const SLEEP_SHIFT_MAX_MS: u32 = 25_000;

/// Small SplitMix64 PRNG so every mascot has deterministic desync and testable schedules with fixed seeds.
#[derive(Debug, Clone)]
pub struct SeededRng {
    state: u64,
}

impl SeededRng {
    pub fn new(seed: u64) -> Self {
        Self { state: if seed == 0 { 0x9E37_79B9_7F4A_7C15 } else { seed } }
    }

    pub fn from_key(key: &str) -> Self {
        let mut h: u64 = 0xcbf2_9ce4_8422_2325;
        for b in key.as_bytes() {
            h ^= u64::from(*b);
            h = h.wrapping_mul(0x0100_0000_01b3);
        }
        Self::new(h)
    }

    pub fn next_u64(&mut self) -> u64 {
        self.state = self.state.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.state;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    pub fn next_f32(&mut self) -> f32 {
        ((self.next_u64() >> 40) as f32) / ((1u32 << 24) as f32)
    }

    pub fn range_f32(&mut self, min: f32, max: f32) -> f32 {
        min + self.next_f32() * (max - min)
    }

    pub fn range_ms(&mut self, min: u32, max: u32) -> f64 {
        min as f64 + (self.next_f32() as f64) * (max.saturating_sub(min) as f64)
    }
}

#[derive(Debug, Clone, Copy)]
enum PendingEvent {
    DoubleBlink { at_ms: f64, slow: bool },
    GlanceReturn { at_ms: f64, x: f32, y: f32, hold_ms: f64 },
    GlanceReset { at_ms: f64 },
}

/// Per-instance life scheduler: blinks, 2D glances, non-repeating idle fidgets and sleeping posture shifts.
#[derive(Debug, Clone)]
pub struct MascotLife {
    rng: SeededRng,
    spec: Option<StateSpec>,
    next_blink_ms: f64,
    next_glance_ms: f64,
    next_fidget_ms: f64,
    next_sleep_shift_ms: f64,
    blink_start_ms: Option<f64>,
    blink_anim: &'static Anim,
    pub look_x: f32,
    pub look_y: f32,
    pub sleep_yaw: f32,
    pub sleep_roll: f32,
    last_fidget: Option<Fidget>,
    pending_fidget: Option<(Fidget, f32)>,
    pending: Vec<PendingEvent>,
}

impl MascotLife {
    pub fn new(rng: SeededRng) -> Self {
        Self {
            rng,
            spec: None,
            next_blink_ms: f64::INFINITY,
            next_glance_ms: f64::INFINITY,
            next_fidget_ms: f64::INFINITY,
            next_sleep_shift_ms: f64::INFINITY,
            blink_start_ms: None,
            blink_anim: &anims::BLINK,
            look_x: 0.0,
            look_y: 0.0,
            sleep_yaw: 0.0,
            sleep_roll: 0.0,
            last_fidget: None,
            pending_fidget: None,
            pending: Vec::new(),
        }
    }

    pub fn take_fidget(&mut self) -> Option<(Fidget, f32)> {
        self.pending_fidget.take()
    }

    pub fn enter(&mut self, state: MascotState, now_ms: f64) {
        let spec = state_spec(state);
        self.spec = Some(spec);
        self.pending.clear();
        self.look_x = 0.0;
        self.look_y = 0.0;
        self.sleep_yaw = 0.0;
        self.sleep_roll = 0.0;
        self.pending_fidget = None;
        self.blink_start_ms = None;
        self.next_blink_ms = spec.blink.map_or(f64::INFINITY, |b| {
            let mult = 0.5 + self.rng.next_f32() as f64 * 0.5;
            now_ms + self.rng.range_ms(b.min_ms, b.max_ms) * mult
        });
        self.next_glance_ms = spec
            .glance
            .map_or(f64::INFINITY, |g| now_ms + self.rng.range_ms(g.min_ms, g.max_ms));
        self.next_fidget_ms = if spec.fidgets {
            now_ms + self.rng.range_ms(FIDGET_MIN_MS, FIDGET_MAX_MS) * (0.35 + 0.65 * self.rng.next_f32() as f64)
        } else {
            f64::INFINITY
        };
        self.next_sleep_shift_ms = if spec.sleeping_shift {
            now_ms + self.rng.range_ms(SLEEP_SHIFT_MIN_MS, SLEEP_SHIFT_MAX_MS)
        } else {
            f64::INFINITY
        };
    }

    pub fn stop_glancing(&mut self) {
        self.look_x = 0.0;
        self.look_y = 0.0;
        self.pending.retain(|e| matches!(e, PendingEvent::DoubleBlink { .. }));
    }

    pub fn tick(&mut self, now_ms: f64, reduced_motion: bool) {
        let Some(spec) = self.spec else { return };
        self.run_due(now_ms, reduced_motion);

        if let Some(b) = spec.blink {
            if now_ms >= self.next_blink_ms {
                self.start_blink(b.anim, now_ms);
                if self.rng.next_f32() < b.double_chance {
                    let slow = b.anim.duration_ms > anims::BLINK.duration_ms;
                    self.pending.push(PendingEvent::DoubleBlink {
                        at_ms: now_ms + anims::BLINK.duration_ms as f64 + 110.0,
                        slow,
                    });
                }
                self.next_blink_ms = now_ms + self.rng.range_ms(b.min_ms, b.max_ms);
            }
        }
        if let Some(g) = spec.glance {
            if now_ms >= self.next_glance_ms {
                if !reduced_motion {
                    let angle = self.rng.next_f32() * TAU;
                    let x = angle.cos();
                    let y = angle.sin() * 0.7;
                    let hold = self.rng.range_ms(g.hold_min_ms, g.hold_max_ms);
                    self.look_x = x;
                    self.look_y = y;
                    self.pending.push(PendingEvent::GlanceReturn { at_ms: now_ms + hold, x, y, hold_ms: hold });
                }
                self.next_glance_ms = now_ms + self.rng.range_ms(g.min_ms, g.max_ms);
            }
        }
        if now_ms >= self.next_fidget_ms {
            if !reduced_motion {
                let fidget = self.pick_fidget();
                let dir = if self.rng.next_f32() < 0.5 { 1.0 } else { -1.0 };
                self.pending_fidget = Some((fidget, dir));
            }
            self.next_fidget_ms = now_ms + self.rng.range_ms(FIDGET_MIN_MS, FIDGET_MAX_MS);
        }
        if now_ms >= self.next_sleep_shift_ms {
            if !reduced_motion {
                self.sleep_yaw = self.rng.range_f32(-14.0, 14.0);
                self.sleep_roll = self.rng.range_f32(-4.5, 4.5);
            }
            self.next_sleep_shift_ms = now_ms + self.rng.range_ms(SLEEP_SHIFT_MIN_MS, SLEEP_SHIFT_MAX_MS);
        }
        if spec.scan_eyes {
            if reduced_motion {
                self.look_x = 0.0;
                self.look_y = 0.0;
            } else {
                self.look_x = ((now_ms / 1700.0) as f32 * TAU).sin() * 0.9;
                self.look_y = 0.15;
            }
        }
    }

    pub fn blink_scale_y(&self, now_ms: f64) -> f32 {
        let Some(start) = self.blink_start_ms else { return 1.0 };
        let local = (now_ms - start) as f32;
        let dur = self.blink_anim.duration_ms as f32;
        if local < 0.0 || local > dur + 20.0 {
            return 1.0;
        }
        self.blink_anim.sample((local / dur).clamp(0.0, 1.0), 1.0).sy
    }

    fn start_blink(&mut self, anim: &'static Anim, now_ms: f64) {
        self.blink_anim = anim;
        self.blink_start_ms = Some(now_ms);
    }

    fn pick_fidget(&mut self) -> Fidget {
        let mut candidates = [Fidget::LookAround; 5];
        let mut n = 0;
        for f in Fidget::ALL {
            if Some(f) != self.last_fidget && n < candidates.len() {
                candidates[n] = f;
                n += 1;
            }
        }
        let chosen = candidates[(self.rng.next_u64() as usize) % n];
        self.last_fidget = Some(chosen);
        chosen
    }

    fn run_due(&mut self, now_ms: f64, reduced_motion: bool) {
        let mut idx = 0;
        while idx < self.pending.len() {
            let at = match self.pending[idx] {
                PendingEvent::DoubleBlink { at_ms, .. }
                | PendingEvent::GlanceReturn { at_ms, .. }
                | PendingEvent::GlanceReset { at_ms } => at_ms,
            };
            if at > now_ms {
                idx += 1;
                continue;
            }
            let ev = self.pending.remove(idx);
            match ev {
                PendingEvent::DoubleBlink { at_ms, slow } => {
                    self.start_blink(if slow { &anims::BLINK_SLOW } else { &anims::BLINK }, at_ms);
                }
                PendingEvent::GlanceReturn { at_ms, x, y, hold_ms } => {
                    self.look_x = 0.0;
                    self.look_y = 0.0;
                    if !reduced_motion && self.rng.next_f32() < 0.3 {
                        self.look_x = -x;
                        self.look_y = y * 0.5;
                        self.pending.push(PendingEvent::GlanceReset { at_ms: at_ms + hold_ms * 0.7 });
                    }
                }
                PendingEvent::GlanceReset { .. } => {
                    self.look_x = 0.0;
                    self.look_y = 0.0;
                }
            }
        }
    }
}
