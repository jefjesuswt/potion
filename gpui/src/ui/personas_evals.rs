use crate::i18n::{fill, tr};
use crate::protocol::eval::EvalResult;
use crate::state::app_state::AppState;
use crate::theme::theme_colors;
use crate::ui::kit::{card, empty_hint, loading};
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, px, FontWeight, InteractiveElement, IntoElement, ParentElement, SharedString, Styled,
};

pub fn eval_winner_label(eval: &EvalResult) -> String {
    if eval.winner == "tie" {
        tr("Tie").to_string()
    } else {
        fill(tr("Winner: {}"), &[&eval.winner])
    }
}

pub fn format_eval_score(score: f64) -> String {
    if score.fract() == 0.0 {
        format!("{}/10", score as i64)
    } else {
        format!("{score}/10")
    }
}

pub fn eval_section(state: &AppState) -> impl IntoElement {
    let phase = &state.phase4;
    let c = theme_colors(state.dark_mode);
    let inner: gpui_kit::AnyElement = if phase.evals_error.is_some() {
        Label::new(tr("Couldn't load evals."))
            .id("persona_evals_error")
            .text_color(c.err)
            .into_any_element()
    } else if phase.evals_loading || phase.evals.is_none() {
        loading(Some(tr("Loading evals…")), c).id("persona_evals_loading").into_any_element()
    } else if phase.evals.as_ref().is_some_and(|list| list.is_empty()) {
        empty_hint(tr("No evals yet."), c).text_sm().id("persona_evals_empty").into_any_element()
    } else {
        let mut runs = Vec::new();
        for eval in phase.evals.iter().flatten().take(10) {
            runs.push(eval_run(eval, state.dark_mode));
        }
        div()
            .flex()
            .flex_col()
            .gap(px(8.0))
            .children(runs)
            .into_any_element()
    };

    div()
        .id("persona_evals_section")
        .flex()
        .flex_col()
        .gap(px(6.0))
        .child(Label::new(tr("Evals")).font_weight(FontWeight::SEMIBOLD))
        .child(inner)
}

fn eval_run(eval: &EvalResult, dark: bool) -> impl IntoElement {
    let mut scores = Vec::new();
    for score in &eval.scores {
        scores.push(
            div()
                .flex()
                .flex_col()
                .gap(px(1.0))
                .child(
                    div()
                        .flex()
                        .items_center()
                        .justify_between()
                        .child(Label::new(score.label.clone()))
                        .child(Label::new(format_eval_score(score.score))),
                )
                .children(
                    (!score.reason.is_empty()).then(|| Label::new(score.reason.clone()).text_xs()),
                ),
        );
    }

    let c = theme_colors(dark);
    card(c.surface2, 10.0, 10.0, false, c)
        .id(SharedString::from(format!("eval_run_{}", eval.id)))
        .gap(px(6.0))
        .child(
            div()
                .flex()
                .items_center()
                .justify_between()
                .child(Label::new(eval.task.clone()))
                .child(
                    Label::new(eval_winner_label(eval))
                        .id(SharedString::from(format!("eval_winner_{}", eval.id))),
                ),
        )
        .children(scores)
}
