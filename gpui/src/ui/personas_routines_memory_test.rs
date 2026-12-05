use super::memory::{render_proposals_section, MemoryHost, MEMORY_EMPTY_TITLE};
use super::personas::{render_personas_area, PersonasHost};
use super::inputs::{PersonaInputs, RoutineInputs};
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

/// The app state plus the persona editor's (which lives in `PersonasView` in the app).
struct PagesData {
    app: AppState,
    persona_editor: crate::state::persona_editor_state::PersonaEditorState,
    knowledge: crate::state::knowledge_state::KnowledgeState,
    pairing: crate::state::pairing_state::PairingState,
}

impl std::ops::Deref for PagesData {
    type Target = AppState;
    fn deref(&self) -> &AppState {
        &self.app
    }
}

impl std::ops::DerefMut for PagesData {
    fn deref_mut(&mut self) -> &mut AppState {
        &mut self.app
    }
}

struct PagesHarness {
    app: PagesData,
    persona: PersonaInputs,
    routine: RoutineInputs,
    routines: crate::state::routines_state::RoutinesState,
    mode: Mode,
}

impl PersonasHost for PagesHarness {
    fn persona_inputs(&self) -> &PersonaInputs { &self.persona }
    fn on_new_persona(&mut self, _: &mut Window, _: &mut Context<Self>) {}
    fn on_edit_persona(&mut self, _: String, _: &mut Context<Self>) {}
    fn on_toggle_persona_reflect(&mut self, c: bool, cx: &mut Context<Self>) {
        if let Some(p) = &mut self.app.persona_editor.editing { p.reflect = c; }
        cx.notify();
    }
    fn on_save_persona(&mut self, _: &mut Window, _: &mut Context<Self>) {}
    fn on_change_persona(&mut self, change: crate::ui::persona_change::PersonaChange, cx: &mut Context<Self>) {
        crate::ui::persona_change::apply(&mut self.app.persona_editor, change, &[]);
        cx.notify();
    }
}

impl RoutinesHost for PagesHarness {
    fn routine_inputs(&self) -> &RoutineInputs { &self.routine }
    fn on_new_routine(&mut self, _: &mut Window, _: &mut Context<Self>) {}
    fn on_edit_routine(&mut self, _: String, _: &mut Window, _: &mut Context<Self>) {}
    fn on_toggle_routine(&mut self, _: String, _: bool, _: &mut Context<Self>) {}
    fn on_run_routine(&mut self, _: String, _: &mut Context<Self>) {}
    fn on_toggle_routine_runs(&mut self, _: String, _: &mut Context<Self>) {}
    fn on_save_routine(&mut self, _: &mut Window, _: &mut Context<Self>) {}
    fn on_close_routine_editor(&mut self, _: &mut Context<Self>) {}
    fn on_delete_routine(&mut self, _: String, _: &mut Context<Self>) {}
    fn on_edit_routine_draft(&mut self, _: super::routines::RoutineDraftEdit, _: &mut Window, _: &mut Context<Self>) {}
}

impl MemoryHost for PagesHarness {
    fn on_run_reflect(&mut self, _: &mut Context<Self>) {}
    fn on_resolve_proposal(&mut self, id: String, _: MemoryProposalDecision, cx: &mut Context<Self>) {
        self.app.knowledge.remove_proposal(&id);
        cx.notify();
    }
}

impl Render for PagesHarness {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        match self.mode {
            Mode::Personas => {
                let page = super::personas::PersonasPage { persona_editor: &self.app.persona_editor, personas: &self.app.personas, models: &self.app.models, dark_mode: self.app.dark_mode };
                render_personas_area(self, &page, cx).into_any_element()
            }
            Mode::Routines => render_routines_area(self, &self.routines, &self.app.personas, self.app.dark_mode, cx).into_any_element(),
            Mode::Memory => {
                let page = super::settings_harness_test::page(&self.app.app, &self.app.knowledge, &self.app.pairing, Default::default());
                render_proposals_section(self, &page, cx).into_any_element()
            }
        }
    }
}

fn open_p4(cx: &mut TestAppContext, mode: Mode, init_fn: impl FnOnce(&mut PagesData)) -> (gpui_kit::AnyWindowHandle, gpui_kit::Entity<PagesHarness>) {
    open_p4_sized(cx, mode, 3200.0, init_fn)
}

fn open_p4_sized(cx: &mut TestAppContext, mode: Mode, height: f32, init_fn: impl FnOnce(&mut PagesData)) -> (gpui_kit::AnyWindowHandle, gpui_kit::Entity<PagesHarness>) {
    cx.update(gpui_kit::init);
    let mut app = PagesData { app: AppState::new(ConnectionState::NotPaired), persona_editor: Default::default(), knowledge: Default::default(), pairing: Default::default() };
    init_fn(&mut app);
    cx.update(|cx| {
        // Tall enough that the whole persona editor (evals at the bottom) is laid out.
        let tall = WindowOptions { window_bounds: Some(gpui_kit::WindowBounds::Windowed(gpui_kit::Bounds::new(gpui_kit::point(gpui_kit::px(0.0), gpui_kit::px(0.0)), gpui_kit::size(gpui_kit::px(1280.0), gpui_kit::px(height))))), ..Default::default() };
        gpui_kit::open_window(tall, cx, move |window, cx| {
            cx.new(|cx| {
                let (persona, routine) = (PersonaInputs::new(window, cx), RoutineInputs::new(window, cx));
                PagesHarness { app, persona, routine, routines: Default::default(), mode }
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
        app.persona_editor.creating = true;
        app.persona_editor.editing = Some(sample_profile(false));
    });
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(!t.iter().any(|s| s == "Evals"));
        assert!(win.try_find("persona_reflect_toggle").is_some());
    }).unwrap();

    view.update(cx, |v, cx| {
        v.app.persona_editor.creating = false;
        v.app.persona_editor.begin_evals();
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == "Evals"));
        assert!(t.iter().any(|s| s == "Loading evals…"));
        assert!(win.try_find("persona_evals_loading").is_some());
    }).unwrap();

    view.update(cx, |v, cx| {
        v.app.persona_editor.set_evals(vec![]);
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == "No evals yet."));
        assert!(win.try_find("persona_evals_empty").is_some());
    }).unwrap();

    view.update(cx, |v, cx| {
        v.app.persona_editor.set_evals(vec![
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
        v.app.persona_editor.fail_evals("boom".into());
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
        std::rc::Rc::make_mut(&mut app.personas).push(PersonaSummary { id: "ada".into(), name: "Ada".into(), role: "coordinador".into(), model: "opus".into(), color: None, shape: None, effort: None, permission_mode: Default::default(), runtime: "claude".into(), memory_chars: None });
    });
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == ROUTINES_EMPTY_TITLE));
        assert!(win.try_find("routine_new").is_some());
    }).unwrap();

    view.update(cx, |v, cx| {
        v.routines.upsert(routine_json(serde_json::json!({
            "id": "r1", "name": "Audit", "personaId": "ada", "prompt": "check",
            "schedule": {"kind": "daily", "hour": 9, "minute": 0}, "enabled": false,
            "access": {"edits": false, "web": false, "commands": ["git status"]},
            "recent": ["success", "error"], "lastRunAt": 100, "lastSummary": "all good", "lastDurationMs": 4000,
            "createdAt": 1, "updatedAt": 1
        })));
        v.routines.set_runs("r1".into(), vec![RoutineRun {
            id: "run1".into(), routine_id: "r1".into(), session_id: Some("s1".into()),
            trigger: RoutineTrigger::Manual, status: RoutineRunStatus::Success, started_at: 100, ended_at: Some(200), summary: Some("all good".into()), error: None,
        }]);
        v.routines.selected_runs = Some("r1".into());
        v.routines.error = Some("save failed".into());
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == "Audit"));
        assert!(t.iter().any(|s| s == "Paused"), "paused pill in {t:?}");
        assert!(t.iter().any(|s| s == "Every day at 09:00"));
        assert!(t.iter().any(|s| s == "git status"));
        assert!(t.iter().any(|s| s == "save failed"));
        for tag in ["routine_item_r1", "routine_toggle_r1", "routine_run_r1", "routine_edit_r1", "routine_schedule_r1", "routine_trigger_r1", "routine_access_r1", "routine_recent_r1", "routine_runs_r1", "routines_error"] {
            assert!(win.try_find(tag).is_some(), "missing {tag}");
        }
    }).unwrap();

    // Al editar, el editor ocupa la página, por secciones.
    view.update(cx, |v, cx| {
        v.routines.editing = Some(RoutineDraft {
            id: Some("r1".into()), name: "Audit".into(), persona_id: "ada".into(), project_dir: None,
            prompt: "check".into(), schedule: RoutineSchedule::Cron { expr: "0 9 * * 1-5".into() }, enabled: false,
            timezone: None, access: Default::default(), missed_runs: Default::default(), notify: Default::default(),
        });
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == "Weekdays at 09:00"), "cron described in {t:?}");
        for tag in ["routine_editor", "routine_basics", "routine_schedule_editor", "routine_kind_cron", "routine_does", "routine_access_editor", "routine_access_edits", "routine_command_add", "routine_delivery_editor", "routine_persona_ada", "routine_save"] {
            assert!(win.try_find(tag).is_some(), "missing {tag}");
        }
        assert!(win.try_find("routine_item_r1").is_none(), "the editor replaces the list");
        assert!(win.try_find("routine_editor_enabled").is_none(), "pausing lives on the card, not in the editor");
    }).unwrap();
}

/// En una ventana baja, Save y Cancel siguen a la vista: van fijos bajo el scroll, no al final del formulario.
#[gpui_kit::test]
fn routine_editor_keeps_save_in_view_in_a_short_window(cx: &mut TestAppContext) {
    let (w, view) = open_p4_sized(cx, Mode::Routines, 700.0, |_| {});
    view.update(cx, |v, cx| {
        v.routines.editing = Some(RoutineDraft {
            id: None, name: String::new(), persona_id: "ada".into(), project_dir: None,
            prompt: String::new(), schedule: RoutineSchedule::Cron { expr: "0 9 * * 1-5".into() }, enabled: true,
            timezone: None, access: Default::default(), missed_runs: Default::default(), notify: Default::default(),
        });
        cx.notify();
    });
    cx.update_window(w, |_, win, _| {
        let save = win.find("routine_save").bounds();
        let bottom = save.origin.y + save.size.height;
        assert!(bottom <= gpui_kit::px(700.0), "Save sits below the window: {save:?}");
    }).unwrap();
}

fn routine_json(v: serde_json::Value) -> Routine {
    serde_json::from_value(v).expect("routine fixture")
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
        v.app.knowledge.upsert_proposal(MemoryProposal {
            id: "mp-1".into(), persona_id: "kai".into(), session_id: "s1".into(),
            line: "- rule".into(), reason: "why".into(), replaces: Vec::new(), status: MemoryProposalStatus::Pending,
            created_at: 1, resolved_at: None,
        });
        v.app.knowledge.proposals_error = Some("MEMORY_MAX".into());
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

#[gpui_kit::test]
fn routines_view_renders_weekday_name_and_relative_next_run(cx: &mut TestAppContext) {
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_millis() as i64;
    let in_two_hours = now + 2 * 3_600_000 + 30_000;
    let (w, view) = open_p4(cx, Mode::Routines, |app| {
        std::rc::Rc::make_mut(&mut app.personas).push(PersonaSummary {
            id: "ada".into(), name: "Ada".into(), role: "coordinador".into(), model: "opus".into(),
            color: None, shape: None, effort: None, permission_mode: Default::default(),
            runtime: "claude".into(), memory_chars: None,
        });
    });
    view.update(cx, |v, cx| {
        v.routines.upsert(routine_json(serde_json::json!({
            "id": "r-fri", "name": "Friday digest", "personaId": "ada", "prompt": "summarize",
            "schedule": {"kind": "weekly", "dayOfWeek": 5, "hour": 17, "minute": 30}, "enabled": true,
            "nextRunAt": in_two_hours, "createdAt": 1, "updatedAt": 1
        })));
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == "Every Friday at 17:30"), "expected weekday name in {t:?}");
        assert!(t.iter().any(|s| s == "30 17 * * 5"), "expected cron in {t:?}");
        assert!(t.iter().any(|s| s == "Next in 2 h"), "expected relative next run in {t:?}");
        assert!(!t.iter().any(|s| s.contains(&in_two_hours.to_string())), "raw epoch ms leaked into {t:?}");
    })
    .unwrap();
}

/// docs/features/permisos-persona.md, states 1, 2, 4 and 5: no rules to type.
#[gpui_kit::test]
fn persona_tools_are_buttons_and_chips(cx: &mut TestAppContext) {
    let (w, view) = open_p4(cx, Mode::Personas, |app| {
        let mut p = sample_profile(false);
        p.tools = PersonaTools {
            allow: ["Read", "Grep", "Glob", "mcp__potion__board_get"].map(String::from).to_vec(),
            deny: ["Bash(git push *)", "Bash(rm -rf *)"].map(String::from).to_vec(),
        };
        app.persona_editor.editing = Some(p);
    });
    let tools = |view: &gpui_kit::Entity<PagesHarness>, cx: &mut TestAppContext| view.read_with(cx, |v, _| v.app.persona_editor.editing.as_ref().unwrap().tools.clone());

    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == "✓ mcp__potion__board_get"), "{t:?}");
        for id in ["tool_rule_read", "tool_rule_rm_rf", "tool_custom_input", "tool_custom_remove_0"] {
            assert!(win.try_find(id).is_some(), "missing {id}");
        }
        win.click("tool_rule_rm_rf_ask", cx);
    }).unwrap();
    assert!(!tools(&view, cx).deny.contains(&"Bash(rm -rf *)".to_string()));

    // Add one of its own, then remove the old one.
    view.update(cx, |v, cx| v.on_change_persona(crate::ui::persona_change::PersonaChange::AddToolRule("Bash(npm test)".into(), false), cx));
    assert!(tools(&view, cx).allow.contains(&"Bash(npm test)".to_string()));
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        win.click("tool_custom_remove_0", cx);
    }).unwrap();
    assert!(!tools(&view, cx).allow.contains(&"mcp__potion__board_get".to_string()));
}
