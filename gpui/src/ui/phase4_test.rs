use super::memory::{render_proposals_section, MemoryHost, MEMORY_EMPTY_TITLE};
use super::personas::{render_personas_area, PersonasHost};
use super::phase4_inputs::Phase4Inputs;
use super::routines::{render_routines_area, RoutinesHost, ROUTINES_EMPTY_TITLE};
use crate::client::ConnectionState;
use crate::protocol::eval::{EvalOutcome, EvalResult, VariantScore};
use crate::protocol::memory::{MemoryProposal, MemoryProposalDecision, MemoryProposalStatus};
use crate::protocol::persona::{PersonaProfile, PersonaSummary, PersonaTools};
use crate::protocol::routine::{
    Routine, RoutineDraft, RoutineRun, RoutineRunStatus, RoutineSchedule, RoutineTrigger,
};
use crate::state::app_state::AppState;
use gpui_kit::test::TestWindowExt;
use gpui_kit::{
    AppContext, Context, IntoElement, Render, TestAppContext, Window, WindowOptions,
};
use std::collections::HashMap;

#[derive(Clone, Copy)]
enum Mode {
    Personas,
    Routines,
    Memory,
}

struct Phase4Harness {
    app: AppState,
    inputs: Phase4Inputs,
    mode: Mode,
}

impl PersonasHost for Phase4Harness {
    fn persona_inputs(&self) -> &Phase4Inputs { &self.inputs }
    fn on_new_persona(&mut self, _: &mut Window, _: &mut Context<Self>) {}
    fn on_edit_persona(&mut self, _: String, _: &mut Context<Self>) {}
    fn on_toggle_persona_reflect(&mut self, c: bool, cx: &mut Context<Self>) {
        if let Some(p) = &mut self.app.phase4.editing_persona { p.reflect = c; }
        cx.notify();
    }
    fn on_save_persona(&mut self, _: &mut Window, _: &mut Context<Self>) {}
    fn on_change_persona(&mut self, change: crate::ui::persona_change::PersonaChange, cx: &mut Context<Self>) {
        crate::ui::persona_change::apply(&mut self.app.phase4, change, &[]);
        cx.notify();
    }
}

impl RoutinesHost for Phase4Harness {
    fn routine_inputs(&self) -> &Phase4Inputs { &self.inputs }
    fn on_new_routine(&mut self, _: &mut Window, _: &mut Context<Self>) {}
    fn on_edit_routine(&mut self, _: String, _: &mut Window, _: &mut Context<Self>) {}
    fn on_toggle_routine(&mut self, _: String, _: bool, _: &mut Context<Self>) {}
    fn on_run_routine(&mut self, _: String, _: &mut Context<Self>) {}
    fn on_toggle_routine_runs(&mut self, _: String, _: &mut Context<Self>) {}
    fn on_save_routine(&mut self, _: &mut Window, _: &mut Context<Self>) {}
    fn on_close_routine_editor(&mut self, _: &mut Context<Self>) {}
    fn on_delete_routine(&mut self, _: String, _: &mut Context<Self>) {}
    fn on_schedule_daily(&mut self, _: &mut Context<Self>) {}
    fn on_schedule_weekly(&mut self, _: &mut Context<Self>) {}
    fn on_schedule_interval(&mut self, _: &mut Context<Self>) {}
    fn on_toggle_routine_editor_enabled(&mut self, _: bool, _: &mut Context<Self>) {}
}

impl MemoryHost for Phase4Harness {
    fn on_run_reflect(&mut self, _: &mut Context<Self>) {}
    fn on_resolve_proposal(&mut self, id: String, _: MemoryProposalDecision, cx: &mut Context<Self>) {
        self.app.phase4.remove_proposal(&id);
        cx.notify();
    }
}

impl Render for Phase4Harness {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        match self.mode {
            Mode::Personas => render_personas_area(self, &self.app, cx).into_any_element(),
            Mode::Routines => render_routines_area(self, &self.app, cx).into_any_element(),
            Mode::Memory => render_proposals_section(self, &self.app, cx).into_any_element(),
        }
    }
}

fn open_p4(cx: &mut TestAppContext, mode: Mode, init_fn: impl FnOnce(&mut AppState)) -> (gpui_kit::AnyWindowHandle, gpui_kit::Entity<Phase4Harness>) {
    cx.update(gpui_kit::init);
    let mut app = AppState::new(ConnectionState::NotPaired);
    init_fn(&mut app);
    cx.update(|cx| {
        // Tall enough that the whole persona editor (evals at the bottom) is laid out.
        let tall = WindowOptions { window_bounds: Some(gpui_kit::WindowBounds::Windowed(gpui_kit::Bounds::new(gpui_kit::point(gpui_kit::px(0.0), gpui_kit::px(0.0)), gpui_kit::size(gpui_kit::px(1280.0), gpui_kit::px(3200.0))))), ..Default::default() };
        gpui_kit::open_window(tall, cx, move |window, cx| {
            cx.new(|cx| {
                let inputs = Phase4Inputs::new(window, cx);
                Phase4Harness { app, inputs, mode }
            })
        })
        .unwrap()
    })
}

fn sample_profile(reflect: bool) -> PersonaProfile {
    PersonaProfile {
        id: "kai".into(), name: "Kai".into(), role: "worker".into(), runtime: "claude".into(),
        model: "sonnet".into(), agent: None, effort: None, permission_mode: Default::default(),
        tools: PersonaTools::default(), max_turns: 60, color: None, shape: None,
        reflect, soul: String::new(), memory: String::new(),
    }
}

fn texts(win: &mut gpui_kit::Window, cx: &mut gpui_kit::App) -> Vec<String> {
    win.render_frame(cx);
    gpui_kit::base::test_support::texts(win)
        .into_iter()
        .filter(|t| t.visible())
        .map(|t| t.text().to_string())
        .collect()
}

#[gpui_kit::test]
fn persona_evals_covers_new_loading_empty_runs_and_error(cx: &mut TestAppContext) {
    let (w, view) = open_p4(cx, Mode::Personas, |app| {
        app.phase4.creating_persona = true;
        app.phase4.editing_persona = Some(sample_profile(false));
    });
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(!t.iter().any(|s| s == "Evals"));
        assert!(win.try_find("persona_reflect_toggle").is_some());
    }).unwrap();

    view.update(cx, |v, cx| {
        v.app.phase4.creating_persona = false;
        v.app.phase4.begin_evals();
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == "Evals"));
        assert!(t.iter().any(|s| s == "Loading evals…"));
        assert!(win.try_find("persona_evals_loading").is_some());
    }).unwrap();

    view.update(cx, |v, cx| {
        v.app.phase4.set_evals(vec![]);
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == "No evals yet."));
        assert!(win.try_find("persona_evals_empty").is_some());
    }).unwrap();

    view.update(cx, |v, cx| {
        v.app.phase4.set_evals(vec![
            EvalResult {
                id: "ev-1".into(), created_at: 1, base_persona_id: Some("kai".into()),
                judge_persona_id: Some("rex".into()), task: "t".into(), rubric: "r".into(),
                scores: vec![VariantScore { label: "soul-breve".into(), score: 9.0, reason: "ok".into(), output: "x".into(), outcome: EvalOutcome::Success }],
                winner: "soul-breve".into(), blind_mapping: HashMap::new(), judge_raw: String::new(),
            },
            EvalResult {
                id: "ev-2".into(), created_at: 2, base_persona_id: Some("kai".into()),
                judge_persona_id: Some("rex".into()), task: "t2".into(), rubric: "r".into(),
                scores: vec![], winner: "tie".into(), blind_mapping: HashMap::new(), judge_raw: String::new(),
            },
        ]);
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == "Winner: soul-breve"));
        assert!(t.iter().any(|s| s == "Tie"));
        assert!(win.try_find("eval_winner_ev-1").is_some());
        assert!(win.try_find("eval_winner_ev-2").is_some());
    }).unwrap();

    view.update(cx, |v, cx| {
        v.app.phase4.fail_evals("boom".into());
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == "Couldn't load evals."));
        assert!(win.try_find("persona_evals_error").is_some());
    }).unwrap();
}

#[gpui_kit::test]
fn routines_covers_empty_list_paused_editor_runs_and_error(cx: &mut TestAppContext) {
    let (w, view) = open_p4(cx, Mode::Routines, |app| {
        app.personas.push(PersonaSummary { id: "ada".into(), name: "Ada".into(), role: "coordinador".into(), model: "opus".into(), color: None, shape: None, effort: None, permission_mode: Default::default(), runtime: "claude".into(), memory_chars: None });
    });
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == ROUTINES_EMPTY_TITLE));
        assert!(win.try_find("routine_new").is_some());
    }).unwrap();

    view.update(cx, |v, cx| {
        v.app.phase4.upsert_routine(Routine {
            id: "r1".into(), name: "Audit".into(), persona_id: "ada".into(), project_dir: None,
            prompt: "check".into(), schedule: RoutineSchedule::Daily { hour: 9, minute: 0 },
            enabled: false, last_run_at: None, next_run_at: None, last_status: None, created_at: 1, updated_at: 1,
        });
        v.app.phase4.set_routine_runs("r1".into(), vec![RoutineRun {
            id: "run1".into(), routine_id: "r1".into(), session_id: Some("s1".into()),
            trigger: RoutineTrigger::Manual, status: RoutineRunStatus::Success, started_at: 100, ended_at: Some(200), summary: None, error: None,
        }]);
        v.app.phase4.selected_routine_runs = Some("r1".into());
        v.app.phase4.editing_routine = Some(RoutineDraft {
            id: Some("r1".into()), name: "Audit".into(), persona_id: "ada".into(), project_dir: None,
            prompt: "check".into(), schedule: RoutineSchedule::Daily { hour: 9, minute: 0 }, enabled: false,
        });
        v.app.phase4.routines_error = Some("save failed".into());
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == "Audit"));
        assert!(t.iter().any(|s| s == "Paused"));
        assert!(t.iter().any(|s| s == "save failed"));
        assert!(win.try_find("routine_toggle_r1").is_some());
        assert!(win.try_find("routine_run_r1").is_some());
        assert!(win.try_find("routine_save").is_some());
        assert!(win.try_find("routines_error").is_some());
    }).unwrap();
}

#[gpui_kit::test]
fn memory_proposals_covers_empty_pending_resolve_and_error(cx: &mut TestAppContext) {
    let (w, view) = open_p4(cx, Mode::Memory, |_| {});
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == MEMORY_EMPTY_TITLE));
        assert!(win.try_find("memory_reflect_run").is_some());
    }).unwrap();

    view.update(cx, |v, cx| {
        v.app.phase4.upsert_proposal(MemoryProposal {
            id: "mp-1".into(), persona_id: "kai".into(), session_id: "s1".into(),
            line: "- rule".into(), reason: "why".into(), replaces: Vec::new(), status: MemoryProposalStatus::Pending,
            created_at: 1, resolved_at: None,
        });
        v.app.phase4.memory_error = Some("MEMORY_MAX".into());
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == "- rule"));
        assert!(t.iter().any(|s| s == "why"));
        assert!(t.iter().any(|s| s == "MEMORY_MAX"));
        assert!(win.try_find("memory_approve_mp-1").is_some());
        assert!(win.try_find("memory_reject_mp-1").is_some());
        assert!(win.try_find("memory_proposals_error").is_some());
        win.click("memory_approve_mp-1", cx);
        let after = texts(win, cx);
        assert!(after.iter().any(|s| s == MEMORY_EMPTY_TITLE));
    }).unwrap();
}

#[test]
fn routine_schedule_names_weekday_and_next_run_is_human_readable() {
    use crate::ui::routines::{next_run_label_with, schedule_label, LocalClock};

    assert_eq!(schedule_label(&RoutineSchedule::Weekly { day_of_week: 0, hour: 9, minute: 0 }), "weekly Sun 09:00");
    assert_eq!(schedule_label(&RoutineSchedule::Weekly { day_of_week: 5, hour: 17, minute: 30 }), "weekly Fri 17:30");
    assert_eq!(schedule_label(&RoutineSchedule::Weekly { day_of_week: 6, hour: 8, minute: 5 }), "weekly Sat 08:05");

    // Synthetic local clock anchored at UTC (day_index 20788 = 2026-12-01, Tuesday, wday=2).
    let utc = |ms: i64| {
        let secs = ms.div_euclid(1_000);
        let day_index = secs.div_euclid(86_400);
        let rem = secs.rem_euclid(86_400);
        LocalClock {
            day_index,
            wday: (day_index + 4).rem_euclid(7) as u8,
            hour: (rem / 3_600) as u8,
            minute: ((rem % 3_600) / 60) as u8,
        }
    };
    let now = 20_788 * 86_400_000 + 12 * 3_600_000;
    assert_eq!(next_run_label_with(None, now, utc), "next —");
    assert_eq!(next_run_label_with(Some(now + 30_000), now, utc), "next soon");
    assert_eq!(next_run_label_with(Some(now + 15 * 60_000), now, utc), "next in 15 min");
    assert_eq!(next_run_label_with(Some(now + 2 * 3_600_000), now, utc), "next in 2 h");
    let tomorrow_1730 = 20_789 * 86_400_000 + 17 * 3_600_000 + 30 * 60_000;
    assert_eq!(next_run_label_with(Some(tomorrow_1730), now, utc), "next tomorrow 17:30");
    let friday_1730 = 20_791 * 86_400_000 + 17 * 3_600_000 + 30 * 60_000;
    assert_eq!(next_run_label_with(Some(friday_1730), now, utc), "next Fri 17:30");
}

#[gpui_kit::test]
fn routines_view_renders_weekday_name_and_relative_next_run(cx: &mut TestAppContext) {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_millis() as i64;
    let in_two_hours = now + 2 * 3_600_000 + 30_000;
    let raw_ts = in_two_hours.to_string();
    let (w, view) = open_p4(cx, Mode::Routines, |app| {
        app.personas.push(PersonaSummary {
            id: "ada".into(), name: "Ada".into(), role: "coordinador".into(), model: "opus".into(),
            color: None, shape: None, effort: None, permission_mode: Default::default(),
            runtime: "claude".into(), memory_chars: None,
        });
    });
    view.update(cx, |v, cx| {
        v.app.phase4.upsert_routine(Routine {
            id: "r-fri".into(), name: "Friday digest".into(), persona_id: "ada".into(), project_dir: None,
            prompt: "summarize".into(), schedule: RoutineSchedule::Weekly { day_of_week: 5, hour: 17, minute: 30 },
            enabled: true, last_run_at: None, next_run_at: Some(in_two_hours), last_status: None, created_at: 1, updated_at: 1,
        });
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == "Ada · weekly Fri 17:30"), "expected weekday name in {t:?}");
        assert!(t.iter().any(|s| s == "next in 2 h"), "expected relative next run in {t:?}");
        assert!(!t.iter().any(|s| s.contains(&raw_ts)), "raw epoch ms leaked into {t:?}");
    })
    .unwrap();
}
