use crate::i18n::tr;
use crate::protocol::routine::RoutineRun;
use crate::state::app_state::AppState;
use crate::theme::theme_colors;
use crate::ui::routines::run_status_label;
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, px, FontWeight, InteractiveElement, IntoElement, ParentElement, SharedString, Styled,
};

pub fn runs_section(routine_id: &str, runs: &[RoutineRun], state: &AppState) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let mut rows = Vec::with_capacity(runs.len());
    for run in runs {
        rows.push(
            div()
                .flex()
                .items_center()
                .gap(px(8.0))
                .child(Label::new(run_status_label(run.status)))
                .child(Label::new(run.started_at.to_string()))
                .children(
                    run.session_id
                        .as_ref()
                        .map(|session| Label::new(session.clone()).text_xs()),
                )
                .children(run.error.as_ref().map(|error| Label::new(error.clone()))),
        );
    }
    div()
        .id(SharedString::from(format!("routine_runs_{routine_id}")))
        .flex()
        .flex_col()
        .gap(px(4.0))
        .p(px(10.0))
        .rounded(px(10.0))
        .bg(c.surface3)
        .child(Label::new(tr("Run history")).font_weight(FontWeight::SEMIBOLD))
        .children(rows)
}
