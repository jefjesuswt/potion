//! Historial de corridas de una rutina: estado, disparador, cuándo, cuánto duró y su resumen.

use crate::i18n::tr;
use crate::protocol::routine::{RoutineRun, RoutineRunStatus, RoutineTrigger};
use crate::state::app_state::AppState;
use crate::theme::theme_colors;
use crate::ui::kit::{card, pill, PillSize, Tone};
use crate::ui::markdown::markdown;
use crate::ui::routines::run_status_label;
use crate::ui::sidebar_state::ago_phrase;
use gpui_kit::component::label::Label;
use gpui_kit::{div, px, InteractiveElement, IntoElement, ParentElement, SharedString, Styled};

fn tone(s: RoutineRunStatus) -> Tone {
    match s {
        RoutineRunStatus::Success => Tone::Ok,
        RoutineRunStatus::Error => Tone::Err,
        RoutineRunStatus::Running => Tone::Info,
        RoutineRunStatus::Interrupted | RoutineRunStatus::Missed => Tone::Neutral,
    }
}

pub fn runs_section(routine_id: &str, routine_name: &str, runs: &[RoutineRun], state: &AppState, now: i64) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let rows = runs.iter().map(|run| {
        let trigger = match run.trigger {
            RoutineTrigger::Schedule => tr("scheduled"),
            RoutineTrigger::Manual => tr("manual"),
        };
        let duration = run.ended_at.map(|end| {
            let ms = (end - run.started_at).max(0);
            if ms < 60_000 { format!("{} s", (ms / 1_000).max(1)) } else { format!("{} min", ms / 60_000) }
        });
        let meta = [Some(ago_phrase(run.started_at, now)), Some(trigger.to_string()), duration].into_iter().flatten().collect::<Vec<_>>().join(" · ");
        let detail = run.summary.as_deref().or(run.error.as_deref()).map(str::trim).filter(|t| !t.is_empty());
        div()
            .flex()
            .flex_col()
            .gap(px(6.0))
            .py(px(10.0))
            .border_b_1()
            .border_color(c.border)
            .child(
                div()
                    .flex()
                    .items_center()
                    .gap(px(10.0))
                    .child(pill(run_status_label(run.status), tone(run.status), PillSize::Small, c))
                    .child(div().text_color(c.muted).child(meta)),
            )
            .children(detail.map(|t| div().text_color(c.fg).child(markdown(SharedString::from(format!("routine_run_summary_{}", run.id)), t.to_string()))))
    });
    card(c.surface2, 12.0, 16.0, true, c)
        .id(SharedString::from(format!("routine_runs_{routine_id}")))
        .gap(px(4.0))
        .child(Label::new(format!("{} · {routine_name}", tr("Run history"))).text_color(c.muted))
        .children(rows)
}
