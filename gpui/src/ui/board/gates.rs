//! Deterministic gates card inside CardDetail (Compose `GateRunView.kt` + `GateHistory.kt`).
use super::detail::CardDetailHost;
use crate::i18n::{fill, tr};
use crate::protocol::board::{Card, GateRun, GateStatus};
use crate::state::board_state::BoardState;
use crate::state::pipeline::{gate_duration, gate_summary};
use crate::theme::{theme_colors, FONT_MONO};
use crate::ui::kit::section;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::label::Label;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement, SharedString,
    StatefulInteractiveElement, Styled,
};

pub fn render_gate_run<V: CardDetailHost>(
    card: &Card,
    run: &GateRun,
    board: &BoardState,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let summary = gate_summary(run, card.gate_failures);
    let mut box_el = section(tr("Gates · deterministic"), c)
        .child(div().text_sm().text_color(c.fg).child(Label::new(summary)));

    for (ix, step) in run.steps.iter().enumerate() {
        let (mark, mcolor) = match step.status {
            GateStatus::Passed => ("✓", c.ok),
            GateStatus::Failed => ("✕", c.err),
            GateStatus::Running => ("…", c.info),
            GateStatus::Pending => ("·", c.muted),
        };
        let cid = card.id.clone();
        let gname = step.name.clone();
        let gtoggle = step.name.clone();
        let has_out = step.output.as_deref().is_some_and(|o| !o.is_empty());
        let collapsed = board.collapsed_gate_outputs.contains(&step.name);
        let show_out = has_out
            && ((step.status == GateStatus::Failed && !collapsed)
                || (step.status != GateStatus::Failed && collapsed));
        box_el = box_el
            .child(
                div()
                    .flex()
                    .items_center()
                    .justify_between()
                    .gap(px(6.0))
                    .child(
                        div()
                            .id(("gate_row", ix))
                            .flex_1()
                            .min_w_0()
                            .flex()
                            .items_center()
                            .gap(px(6.0))
                            .when(has_out, |d| {
                                d.cursor_pointer().on_click(cx.listener(move |v, _, _, cx| {
                                    v.on_toggle_gate_output(gtoggle.clone(), cx);
                                }))
                            })
                            .child(div().text_xs().font_weight(FontWeight::BOLD).text_color(mcolor).child(mark))
                            .child(div().flex_1().text_xs().text_color(c.fg).child(Label::new(step.name.clone())))
                            .children(step.duration_ms.map(|d| div().text_xs().text_color(c.muted).child(gate_duration(d)))),
                    )
                    .children((run.status != GateStatus::Running).then(|| {
                        Button::new(("rerun_gate", ix))
                            .ghost()
                            .label("↻")
                            .on_click(cx.listener(move |v, _, _, cx| v.on_rerun_gate(cid.clone(), gname.clone(), cx)))
                    })),
            )
            .children(show_out.then(|| {
                let out = step.output.clone().unwrap_or_default();
                div()
                    .id(SharedString::from(format!("gate_out_{ix}")))
                    .max_h(px(220.0))
                    .overflow_y_scroll()
                    .flex()
                    .flex_col()
                    .p(px(8.0))
                    .rounded(px(8.0))
                    .bg(c.bg)
                    .child(Label::new(out).font_family(FONT_MONO).text_xs().text_color(c.fg))
            }));
    }

    if !card.gate_history.is_empty() {
        let n = card.gate_history.len();
        box_el = box_el.child(
            Button::new("toggle_gate_history")
                .ghost()
                .label(fill(tr("Previous runs ({})"), &[&n.to_string()]))
                .on_click(cx.listener(|v, _, _, cx| v.on_toggle_gate_history(cx))),
        );
        if board.expanded_gate_history {
            box_el = box_el.children(card.gate_history.iter().rev().map(|h| {
                div().text_xs().text_color(c.muted).child(Label::new(gate_summary(h, 0)))
            }));
        }
    }
    box_el
}
