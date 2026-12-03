use crate::i18n::tr;
use crate::protocol::routine::RoutineRun;
use crate::state::app_state::AppState;
use crate::theme::theme_colors;
use crate::ui::kit::card;
use crate::ui::routines::run_status_label;
use crate::ui::sidebar_state::ago_phrase;
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, px, FontWeight, InteractiveElement, IntoElement, ParentElement, SharedString, Styled,
};

pub fn runs_section(routine_id: &str, runs: &[RoutineRun], state: &AppState, now: i64) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let mut rows = Vec::with_capacity(runs.len());
    for run in runs {
        rows.push(
            div()
                .flex()
                .items_center()
                .gap(px(8.0))
                .child(Label::new(run_status_label(run.status)))
                .child(Label::new(ago_phrase(run.started_at, now)))
                .children(
                    run.session_id
                        .as_ref()
                        .map(|session| Label::new(session.clone())),
                )
                .children(run.error.as_ref().map(|error| Label::new(error.clone()))),
        );
    }
    card(c.surface3, 10.0, 10.0, false, c)
        .id(SharedString::from(format!("routine_runs_{routine_id}")))
        .gap(px(4.0))
        .child(Label::new(tr("Run history")).font_weight(FontWeight::MEDIUM))
        .children(rows)
}
