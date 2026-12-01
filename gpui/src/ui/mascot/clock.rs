//! Single shared animation clock per GPUI window (`docs/features/mascotas-animadas.md`).
//! Holds per-mascot animators, culls off-screen instances (`content_mask`), and schedules at most one
//! `window.on_next_frame` callback per window — and zero callbacks when no animated mascot is visible.
use super::animator::{MascotAnimator, MascotFrame, MascotInput};
use super::spec::MascotState;
use gpui_kit::{Window, WindowId};
use std::cell::RefCell;
use std::collections::HashMap;
use std::time::Instant;

/// Stale animators not painted for this many ms are swept to keep memory bounded.
const STALE_MS: f64 = 30_000.0;
const SWEEP_EVERY_MS: f64 = 10_000.0;

struct Slot {
    animator: MascotAnimator,
    last_seen_ms: f64,
}

struct WindowClock {
    origin: Instant,
    now_ms: f64,
    frame_scheduled: bool,
    last_sweep_ms: f64,
    visible_animated: usize,
    animators: HashMap<String, Slot>,
}

impl WindowClock {
    fn new() -> Self {
        Self {
            origin: Instant::now(),
            now_ms: 0.0,
            frame_scheduled: false,
            last_sweep_ms: 0.0,
            visible_animated: 0,
            animators: HashMap::new(),
        }
    }

    fn current_ms(&mut self) -> f64 {
        let wall = self.origin.elapsed().as_secs_f64() * 1000.0;
        if wall > self.now_ms {
            self.now_ms = wall;
        }
        self.now_ms
    }

    fn maybe_sweep(&mut self, now_ms: f64) {
        if now_ms - self.last_sweep_ms < SWEEP_EVERY_MS {
            return;
        }
        self.last_sweep_ms = now_ms;
        self.animators.retain(|_, slot| now_ms - slot.last_seen_ms <= STALE_MS);
    }
}

thread_local! {
    static CLOCKS: RefCell<HashMap<WindowId, WindowClock>> = RefCell::new(HashMap::new());
}

/// Whether `state` needs continuous frames (Stopped is frozen; all other states breathe/blink even in reduced motion).
pub fn state_needs_frames(state: MascotState) -> bool {
    state != MascotState::Stopped
}

/// Samples the frame for a visible mascot instance `key` on `window`, and ensures the single shared
/// per-window frame tick is scheduled when `state` animates.
pub fn sample_visible(window: &Window, key: &str, input: MascotInput<'_>) -> MascotFrame {
    let wid = window.window_handle().window_id();
    let needs_tick = state_needs_frames(input.state);
    let (frame, schedule_now) = CLOCKS.with(|map| {
        let mut clocks = map.borrow_mut();
        let wc = clocks.entry(wid).or_insert_with(WindowClock::new);
        let now_ms = wc.current_ms();
        wc.maybe_sweep(now_ms);
        let slot = wc.animators.entry(key.to_string()).or_insert_with(|| Slot {
            animator: MascotAnimator::for_key(key),
            last_seen_ms: now_ms,
        });
        slot.last_seen_ms = now_ms;
        let frame = slot.animator.frame(now_ms, input);
        let schedule = if needs_tick {
            wc.visible_animated += 1;
            if !wc.frame_scheduled {
                wc.frame_scheduled = true;
                true
            } else {
                false
            }
        } else {
            false
        };
        (frame, schedule)
    });

    if schedule_now {
        window.on_next_frame(move |window, _cx| {
            let wid = window.window_handle().window_id();
            CLOCKS.with(|map| {
                if let Some(wc) = map.borrow_mut().get_mut(&wid) {
                    wc.frame_scheduled = false;
                    wc.visible_animated = 0;
                    wc.current_ms();
                }
            });
            window.refresh();
        });
    }
    frame
}

#[cfg(test)]
pub fn clock_stats(window: &Window) -> (bool, usize, usize) {
    let wid = window.window_handle().window_id();
    CLOCKS.with(|map| {
        map.borrow()
            .get(&wid)
            .map_or((false, 0, 0), |wc| (wc.frame_scheduled, wc.visible_animated, wc.animators.len()))
    })
}

#[cfg(test)]
pub fn reset_window_clock(window: &Window) {
    let wid = window.window_handle().window_id();
    CLOCKS.with(|map| {
        map.borrow_mut().remove(&wid);
    });
}
