use crate::protocol::routine::{Routine, RoutineRunStatus, RoutineSchedule};
use crate::state::app_state::AppState;
use crate::theme::theme_colors;
use crate::ui::phase4_inputs::Phase4Inputs;
use crate::ui::phase4_layout::empty_state;
use crate::ui::routines_editor::routine_editor;
use crate::ui::routines_runs::runs_section;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::label::Label;
use gpui_kit::component::switch::Switch;
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement, SharedString,
    StatefulInteractiveElement, Styled, Window,
};

pub trait RoutinesHost: Sized + 'static {
    fn routine_inputs(&self) -> &Phase4Inputs;
    fn on_new_routine(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_edit_routine(&mut self, routine_id: String, window: &mut Window, cx: &mut Context<Self>);
    fn on_toggle_routine(&mut self, routine_id: String, enabled: bool, cx: &mut Context<Self>);
    fn on_run_routine(&mut self, routine_id: String, cx: &mut Context<Self>);
    fn on_toggle_routine_runs(&mut self, routine_id: String, cx: &mut Context<Self>);
    fn on_save_routine(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_close_routine_editor(&mut self, cx: &mut Context<Self>);
    fn on_delete_routine(&mut self, routine_id: String, cx: &mut Context<Self>);
    fn on_schedule_daily(&mut self, cx: &mut Context<Self>);
    fn on_schedule_weekly(&mut self, cx: &mut Context<Self>);
    fn on_schedule_interval(&mut self, cx: &mut Context<Self>);
    fn on_toggle_routine_editor_enabled(&mut self, checked: bool, cx: &mut Context<Self>);
}

pub const ROUTINES_EMPTY_TITLE: &str = "Aún no hay rutinas";

pub fn schedule_label(schedule: &RoutineSchedule) -> String {
    match schedule {
        RoutineSchedule::Daily { hour, minute } => format!("daily {hour:02}:{minute:02}"),
        RoutineSchedule::Weekly {
            day_of_week,
            hour,
            minute,
        } => format!("weekly {day_of_week} {hour:02}:{minute:02}"),
        RoutineSchedule::Interval { every_minutes } => format!("interval {every_minutes}m"),
    }
}

pub fn run_status_label(status: RoutineRunStatus) -> &'static str {
    match status {
        RoutineRunStatus::Running => "running",
        RoutineRunStatus::Success => "success",
        RoutineRunStatus::Error => "error",
        RoutineRunStatus::Interrupted => "interrupted",
    }
}

pub fn render_routines_area<V: RoutinesHost>(
    host: &V,
    state: &AppState,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let phase = &state.phase4;

    let mut rows = Vec::with_capacity(phase.routines.len());
    for routine in &phase.routines {
        rows.push(routine_row(host, routine, state, cx));
    }

    let list: gpui_kit::AnyElement = if phase.routines.is_empty() {
        empty_state(
            "routines_empty",
            ROUTINES_EMPTY_TITLE,
            "Una rutina lanza una sesión con una persona a una hora fija: cada día, cada semana o cada pocos minutos. Crea la primera con «Nueva rutina».",
            state.dark_mode,
        )
        .into_any_element()
    } else {
        div()
            .id("routines_list")
            .flex()
            .flex_col()
            .gap(px(8.0))
            .children(rows)
            .into_any_element()
    };

    let runs = phase
        .selected_routine_runs
        .as_ref()
        .and_then(|id| phase.routine_runs.get(id).map(|runs| (id, runs)))
        .map(|(id, runs)| runs_section(id, runs, state));

    div()
        .size_full()
        .bg(c.bg)
        .text_color(c.fg)
        .flex()
        .flex_col()
        .child(
            div()
                .flex()
                .items_center()
                .justify_between()
                .px(px(14.0))
                .py(px(10.0))
                .border_b_1()
                .border_color(c.border)
                .child(Label::new("Rutinas").font_weight(FontWeight::SEMIBOLD))
                .child(
                    Button::new("routine_new")
                        .primary()
                        .label("Nueva rutina")
                        .on_click(cx.listener(|view, _, window, cx| {
                            view.on_new_routine(window, cx);
                        })),
                ),
        )
        .children(
            phase
                .routines_error
                .as_ref()
                .map(|error| Label::new(error.clone()).id("routines_error").text_color(c.err)),
        )
        .child(
            div()
                .id("routines_scroll")
                .flex_1()
                .min_h_0()
                .overflow_y_scroll()
                .p(px(14.0))
                .flex()
                .flex_col()
                .gap(px(10.0))
                .child(list)
                .children(runs),
        )
        .children(
            phase
                .editing_routine
                .as_ref()
                .map(|_| routine_editor(host, state, cx)),
        )
}

fn routine_row<V: RoutinesHost>(
    _host: &V,
    routine: &Routine,
    state: &AppState,
    cx: &mut Context<V>,
) -> impl IntoElement + use<V> {
    let c = theme_colors(state.dark_mode);
    let id = routine.id.clone();
    let toggle_id = routine.id.clone();
    let run_id = routine.id.clone();
    let runs_id = routine.id.clone();
    let weak = cx.entity().downgrade();
    let persona = state
        .personas
        .iter()
        .find(|p| p.id == routine.persona_id)
        .map(|p| p.name.clone())
        .unwrap_or_else(|| routine.persona_id.clone());
    let paused = !routine.enabled;

    div()
        .id(SharedString::from(format!("routine_item_{}", routine.id)))
        .flex()
        .flex_col()
        .gap(px(5.0))
        .p(px(10.0))
        .rounded(px(10.0))
        .bg(c.surface2)
        .border_1()
        .border_color(c.border)
        .cursor_pointer()
        .on_click(cx.listener(move |view, _, window, cx| {
            view.on_edit_routine(id.clone(), window, cx);
        }))
        .child(
            div()
                .flex()
                .items_center()
                .justify_between()
                .child(Label::new(routine.name.clone()).font_weight(FontWeight::MEDIUM))
                .child(
                    Switch::new(SharedString::from(format!(
                        "routine_toggle_{}",
                        toggle_id
                    )))
                    .checked(routine.enabled)
                    .on_change(move |checked, _, cx| {
                        let _ = weak.update(cx, |view, cx| {
                            view.on_toggle_routine(toggle_id.clone(), *checked, cx);
                        });
                    }),
                ),
        )
        .child(Label::new(format!("{persona} · {}", schedule_label(&routine.schedule))))
        .child(if paused {
            Label::new("Paused").text_color(c.warn)
        } else {
            Label::new(
                routine
                    .next_run_at
                    .map(|ts| format!("next {ts}"))
                    .unwrap_or_else(|| "next —".to_string()),
            )
        })
        .child(
            div()
                .flex()
                .items_center()
                .gap(px(6.0))
                .child(
                    Button::new(SharedString::from(format!("routine_run_{}", run_id)))
                        .label("Ejecutar")
                        .on_click(cx.listener(move |view, _, _, cx| {
                            view.on_run_routine(run_id.clone(), cx);
                        })),
                )
                .child(
                    Button::new(SharedString::from(format!(
                        "routine_runs_toggle_{}",
                        runs_id
                    )))
                    .ghost()
                    .label("Historial")
                    .on_click(cx.listener(move |view, _, _, cx| {
                        view.on_toggle_routine_runs(runs_id.clone(), cx);
                    })),
                ),
        )
}


