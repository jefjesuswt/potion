//! Pure unit tests for the mascot animation engine (curves, keyframes, transforms, eyelid clipping,
//! seeded life scheduler, reduced motion, and 12-mascot tick benchmark).
use super::animator::{MascotAnimator, MascotInput};
use super::anims;
use super::expression::{face_of, Expression};
use super::fidget::Fidget;
use super::keyframes::{sample_stack, Desync, Ease, Play, Xf};
use super::life::{MascotLife, SeededRng, FIDGET_MAX_MS, FIDGET_MIN_MS};
use super::paths::{clipped_eye_polygon, eye_oval_path, fill_path, parse_cached, Mat2D};
use super::spec::{color, shape, shapes, tier, MascotState};
use super::states::sample_motion;
use crate::state::session_activity::WorkKind;
use std::collections::HashSet;
use std::time::Instant;

#[test]
fn cubic_bezier_easings_hit_endpoints_and_back_out_overshoots() {
    for ease in [Ease::Linear, Ease::InOut, Ease::Out, Ease::In, Ease::BackOut, Ease::Settle, Ease::Css] {
        assert!((ease.eval(0.0) - 0.0).abs() < 1e-4, "{ease:?} at 0");
        assert!((ease.eval(1.0) - 1.0).abs() < 1e-4, "{ease:?} at 1");
    }
    assert!((Ease::Linear.eval(0.42) - 0.42).abs() < 1e-4);
    assert!(Ease::Out.eval(0.25) > 0.25, "Ease::Out rises fast");
    assert!(Ease::In.eval(0.25) < 0.25, "Ease::In starts slow");
    assert!(Ease::BackOut.eval(0.6) > 1.0, "BackOut overshoots above 1");
}

#[test]
fn keyframes_scale_with_amplitude_and_delayed_breathe_starts_after_done_hop() {
    let clock = Desync { tempo: 1.0, phase: 0.0 };
    let full = anims::BOB.sample(0.5, 1.0);
    let small = anims::BOB.sample(0.5, 0.4);
    assert!((full.ty - (-2.4)).abs() < 1e-3);
    assert!((small.ty - (-2.4 * 0.4)).abs() < 1e-3);

    let full_b = anims::BREATHE.sample(0.5, 1.0);
    let half_b = anims::BREATHE.sample(0.5, 0.5);
    assert!((full_b.sy - 1.03).abs() < 1e-3);
    assert!((half_b.sy - 1.015).abs() < 1e-3);

    // Done state: hopSquash runs 0..760 ms, then delayed breathe@760 takes over.
    let stack = [Play::now(&anims::HOP_SQUASH), Play::delayed(&anims::BREATHE, 760)];
    let during_hop = sample_stack(&stack, 760.0 * 0.12, clock, |_| 1.0, Xf::IDENTITY, 0.0);
    assert!(during_hop.sx > 1.05 && during_hop.sy < 0.95, "squash before jump: {during_hop:?}");
    let after_hop = sample_stack(&stack, 760.0 + 2100.0, clock, |_| 1.0, Xf::IDENTITY, 0.0);
    assert!((after_hop.sy - 1.03).abs() < 1e-2, "breathe peaks 2100 ms after 760 ms: {after_hop:?}");
}

#[test]
fn mat2d_pivot_transform_and_eyelid_clip_math_are_exact() {
    // Rotating (10, 0) by +90° around (0, 0) gives (0, 10) (clockwise, y downward).
    let (x, y) = Mat2D::rotate_deg(90.0).apply(10.0, 0.0);
    assert!(x.abs() < 1e-4 && (y - 10.0).abs() < 1e-4);

    // Scaling around pivot (50, 90) keeps the pivot fixed.
    let m = Mat2D::IDENTITY.then_scale_about(0.5, 1.5, 50.0, 90.0);
    let (px, py) = m.apply(50.0, 90.0);
    assert!((px - 50.0).abs() < 1e-4 && (py - 90.0).abs() < 1e-4);

    // Eyelid clipping cuts the top of Angry/Sleepy eyes and bottom of Focused eyes.
    let angry = face_of(Expression::Angry).left;
    let poly_l = clipped_eye_polygon(4.4, 6.6, angry, 1.0);
    assert!(poly_l.len() >= 4);
    let min_y = poly_l.iter().map(|p| p.1).fold(f32::INFINITY, f32::min);
    assert!(min_y > -6.6, "upper lid clips top of oval: min_y={min_y}");

    let focused = face_of(Expression::Focused).left;
    let poly_f = clipped_eye_polygon(4.4, 6.6, focused, 1.0);
    let max_y = poly_f.iter().map(|p| p.1).fold(f32::NEG_INFINITY, f32::max);
    assert!(max_y < 6.6, "lower lid clips bottom of oval: max_y={max_y}");
}

#[test]
fn seeded_idle_life_blinks_glances_and_runs_varied_non_repeating_fidgets() {
    // Every idle fidget stays strictly under 1.2 s (ADR 0043).
    for f in Fidget::ALL {
        assert!(f.anim().duration_ms < 1_200, "{f:?} is {} ms (>= 1200)", f.anim().duration_ms);
    }

    let mut life = MascotLife::new(SeededRng::new(42));
    life.enter(MascotState::Idle, 0.0);

    let mut saw_blink = false;
    let mut saw_glance = false;
    let mut fidgets_60s = Vec::new();
    let mut prev: Option<Fidget> = None;
    let mut all_fidgets = Vec::new();
    let mut last_fidget_t: Option<f64> = None;

    // Simulate 10 minutes in 50 ms steps to test 60 s contract + 30+ consecutive fidget intervals.
    for step in 0..12_000 {
        let t = step as f64 * 50.0;
        life.tick(t, false);
        if life.blink_scale_y(t) < 0.5 {
            saw_blink = true;
        }
        if life.look_x.abs() > 0.1 || life.look_y.abs() > 0.1 {
            saw_glance = true;
        }
        if let Some((f, _)) = life.take_fidget() {
            assert_ne!(prev, Some(f), "two identical fidgets in a row: {f:?}");
            if let Some(lt) = last_fidget_t {
                let dt = t - lt;
                assert!(
                    dt >= FIDGET_MIN_MS as f64 - 50.0 && dt <= FIDGET_MAX_MS as f64 + 50.0,
                    "fidget interval {dt} ms outside 8..20 s"
                );
            }
            last_fidget_t = Some(t);
            prev = Some(f);
            if t <= 60_000.0 {
                fidgets_60s.push(f);
            }
            all_fidgets.push(f);
        }
    }

    assert!(saw_blink, "idle mascot must blink");
    assert!(saw_glance, "idle mascot must glance");
    let unique_60s: HashSet<Fidget> = fidgets_60s.iter().copied().collect();
    assert!(unique_60s.len() >= 2, "expected >= 2 distinct fidgets in 60 s, got {fidgets_60s:?}");
    let unique_all: HashSet<Fidget> = all_fidgets.iter().copied().collect();
    assert_eq!(unique_all.len(), Fidget::ALL.len(), "all 6 fidgets should eventually appear");
}

#[test]
fn two_mascots_never_share_phase_or_tempo() {
    let a = MascotAnimator::for_key("sidebar_persona:ada");
    let b = MascotAnimator::for_key("sidebar_persona:kai");
    let c = MascotAnimator::for_key("sidebar_persona:rex");
    assert!((a.clock.phase - b.clock.phase).abs() > 1e-4);
    assert!((b.clock.phase - c.clock.phase).abs() > 1e-4);
    assert!((0.9..=1.1).contains(&a.clock.tempo));
    assert!((0.9..=1.1).contains(&b.clock.tempo));
}

#[test]
fn reduced_motion_removes_hops_and_fidgets_but_keeps_soft_breathing_blinks_and_state_faces() {
    let clock = Desync { tempo: 1.0, phase: 0.0 };
    let t = tier(36.0);
    let m_full = sample_motion(MascotState::WaitingPermission, 180.0, 2100.0, clock, t, false);
    let m_red = sample_motion(MascotState::WaitingPermission, 180.0, 2100.0, clock, t, true);
    assert!(m_full.hop.ty < -1.0, "full motion hops");
    assert_eq!(m_red.hop.ty, 0.0, "reduced motion has no hop");
    assert!(m_red.breathe.sy > 1.0, "reduced motion keeps gentle breathing");
    assert!(m_red.breathe.sy < 1.02, "reduced motion breathing is softer");
    assert_eq!(m_red.alert, Some(Xf::IDENTITY), "static alert badge stays visible");
    assert_eq!(m_red.halo.map(|h| h.o), Some(0.35), "static halo at 0.35");

    // Stopped remains completely frozen in reduced motion too.
    let m_stop = sample_motion(MascotState::Stopped, 2100.0, 2100.0, clock, t, true);
    assert_eq!(m_stop.breathe, Xf::IDENTITY);

    // Blinks still fire in reduced motion, while glances and fidgets stay off.
    let mut anim = MascotAnimator::with_seed(7);
    let mut saw_blink = false;
    for step in 0..400 {
        let now = step as f64 * 30.0;
        let f = anim.frame(now, MascotInput {
            color: color("teal"),
            state: MascotState::Idle,
            tier: t,
            dark: true,
            reduced_motion: true,
        });
        assert_eq!(f.eyes.look_x, 0.0, "no glance in reduced motion");
        assert_eq!(f.head.xf, Xf::IDENTITY, "no fidget motion in reduced motion");
        if f.eyes.blink_sy < 0.5 {
            saw_blink = true;
        }
    }
    assert!(saw_blink, "blinks stay active under reduced motion");

    // Distinct activities keep distinct poses/expressions under reduced motion.
    let thinking = anim.frame(15_000.0, MascotInput {
        color: color("teal"), state: MascotState::Thinking, tier: t, dark: true, reduced_motion: true,
    });
    let writing = anim.frame(15_100.0, MascotInput {
        color: color("teal"), state: MascotState::Writing, tier: t, dark: true, reduced_motion: true,
    });
    let working = anim.frame(15_200.0, MascotInput {
        color: color("teal"), state: MascotState::Working(WorkKind::Running), tier: t, dark: true, reduced_motion: true,
    });
    assert!(thinking.eyes.pose.ty < 0.0 && thinking.motion.dots[0].is_some());
    assert!(writing.eyes.pose.ty > 2.0);
    assert!(working.eyes.left.spec.lid > 0.2 && working.motion.bubbles[0].is_some());
}

#[test]
fn benchmark_twelve_mascots_tick_and_path_build_cost() {
    let states = [
        MascotState::Idle,
        MascotState::Thinking,
        MascotState::Writing,
        MascotState::Working(WorkKind::Reading),
        MascotState::Working(WorkKind::Editing),
        MascotState::Working(WorkKind::Running),
        MascotState::WaitingPermission,
        MascotState::Done,
        MascotState::Starting,
        MascotState::Error,
        MascotState::Sleeping,
        MascotState::Idle,
    ];
    let shs: Vec<_> = shapes().iter().take(12).collect();
    // Warm the one-time SVG segment cache first (done once per app lifetime).
    for sh in &shs {
        let _ = parse_cached(sh.body);
    }
    let mut anims: Vec<MascotAnimator> = (0..12)
        .map(|i| MascotAnimator::for_key(&format!("bench_{i}")))
        .collect();
    let t = tier(36.0);
    let col = color("teal");

    // Measure pure animator tick cost for 12 mascots × 1000 frames.
    let tick_start = Instant::now();
    for frame_ix in 0..1_000 {
        let now = frame_ix as f64 * 16.667;
        for (i, anim) in anims.iter_mut().enumerate() {
            let f = anim.frame(now, MascotInput {
                color: col, state: states[i], tier: t, dark: true, reduced_motion: false,
            });
            std::hint::black_box(f);
        }
    }
    let tick_per_frame_us = tick_start.elapsed().as_secs_f64() * 1e6 / 1_000.0;

    // Measure full tick + vector path build cost for 12 mascots × 100 frames.
    let build_start = Instant::now();
    let mat = Mat2D::IDENTITY.then_scale(0.36, 0.36);
    for frame_ix in 0..100 {
        let now = frame_ix as f64 * 16.667;
        for (i, anim) in anims.iter_mut().enumerate() {
            let f = anim.frame(now, MascotInput {
                color: col, state: states[i], tier: t, dark: true, reduced_motion: false,
            });
            let body = fill_path(&parse_cached(shs[i].body), mat);
            let eye_l = eye_oval_path(4.4, 6.6, f.eyes.left.spec, 1.0, mat);
            let eye_r = eye_oval_path(4.4, 6.6, f.eyes.right.spec, -1.0, mat);
            std::hint::black_box((body, eye_l, eye_r));
        }
    }
    let full_per_frame_us = build_start.elapsed().as_secs_f64() * 1e6 / 100.0;

    eprintln!(
        "[mascot bench] 12 mascots/frame: pure tick = {tick_per_frame_us:.1} µs, tick + path build = {full_per_frame_us:.1} µs"
    );
    // Even in debug mode, 12 mascots must stay well within a 16.6 ms (60 fps) frame budget.
    assert!(tick_per_frame_us < 2_000.0, "pure tick too slow: {tick_per_frame_us:.1} µs");
    assert!(full_per_frame_us < 10_000.0, "path build too slow: {full_per_frame_us:.1} µs");

    // Smoke check every shape parses cleanly through the cached parser.
    for sh in shapes() {
        assert!(!parse_cached(sh.body).is_empty(), "{}", sh.id);
        let _ = shape(sh.id);
    }
}
