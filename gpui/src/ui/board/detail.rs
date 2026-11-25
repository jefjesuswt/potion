use super::arena::{render_arena_section, ArenaHost};
use crate::protocol::board::{Actor, Card, CardStatus, GateRun, GateStatus};
use crate::protocol::persona::PersonaSummary;
use crate::state::board_state::BoardState;
use crate::state::pipeline::{gate_duration, gate_summary};
use crate::theme::theme_colors;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, InputState};
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, img, px, Context, Entity, FontWeight, InteractiveElement, IntoElement, ParentElement,
    StatefulInteractiveElement, Styled, Window,
};
use std::sync::Arc;

pub trait CardDetailHost: ArenaHost {
    fn comment_input(&self) -> &Entity<InputState>;
    fn on_close_detail(&mut self, cx: &mut Context<Self>);
    fn on_move_card(&mut self, card_id: String, to: CardStatus, cx: &mut Context<Self>);
    fn on_rerun_gate(&mut self, card_id: String, gate: String, cx: &mut Context<Self>);
    fn on_toggle_gate_history(&mut self, cx: &mut Context<Self>);
    fn on_open_evidence(&mut self, card_id: String, evidence_id: String, name: String, cx: &mut Context<Self>);
    fn on_add_comment(&mut self, card_id: String, window: &mut Window, cx: &mut Context<Self>);
}

pub fn render_card_detail<V: CardDetailHost>(
    host: &V,
    card: &Card,
    board: &BoardState,
    personas: &[PersonaSummary],
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let cid_comment = card.id.clone();

    div()
        .w(px(420.0))
        .h_full()
        .flex_none()
        .bg(c.surface)
        .border_l_1()
        .border_color(c.border)
        .flex()
        .flex_col()
        .child(
            div()
                .px(px(14.0))
                .py(px(10.0))
                .border_b_1()
                .border_color(c.border)
                .flex()
                .items_center()
                .justify_between()
                .gap(px(8.0))
                .child(div().flex_1().min_w_0().text_sm().font_weight(FontWeight::SEMIBOLD).text_color(c.fg).truncate().child(Label::new(card.title.clone())))
                .child(Button::new("close_card_detail").ghost().label("✕").on_click(cx.listener(|v, _, _, cx| v.on_close_detail(cx)))),
        )
        .child(
            div()
                .id("card_detail_scroll")
                .flex_1()
                .min_h_0()
                .overflow_y_scroll()
                .p(px(14.0))
                .flex()
                .flex_col()
                .gap(px(12.0))
                .children((!card.body.is_empty()).then(|| div().text_xs().text_color(c.muted).child(card.body.clone())))
                .child(render_move_row(card, cx))
                .children(card.gate_run.as_ref().map(|gr| render_gate_run(card, gr, board, dark, cx)))
                .child(render_arena_section(card, board, personas, dark, cx))
                .child(render_evidence_section(card, board, dark, cx))
                .child(render_verdicts_section(card, dark))
                .child(render_comments_section(card, dark)),
        )
        .child(
            div()
                .p(px(10.0))
                .border_t_1()
                .border_color(c.border)
                .flex()
                .items_center()
                .gap(px(6.0))
                .child(div().flex_1().child(Input::new(host.comment_input())))
                .child(Button::new("send_comment_btn").primary().label("Comentar").on_click(cx.listener(move |v, _, window, cx| {
                    v.on_add_comment(cid_comment.clone(), window, cx);
                }))),
        )
}

fn render_move_row<V: CardDetailHost>(card: &Card, cx: &mut Context<V>) -> impl IntoElement {
    let cols = [
        (CardStatus::Backlog, "Backlog"),
        (CardStatus::Ready, "Ready"),
        (CardStatus::InProgress, "In progress"),
        (CardStatus::Review, "Review"),
        (CardStatus::Done, "Done"),
    ];
    div().flex().flex_wrap().gap(px(4.0)).children(cols.into_iter().enumerate().map(|(ix, (st, lbl))| {
        let cid = card.id.clone();
        let active = card.status == st;
        let b = Button::new(("move_col", ix)).label(lbl);
        let b = if active { b.primary() } else { b.ghost() };
        b.on_click(cx.listener(move |v, _, _, cx| v.on_move_card(cid.clone(), st, cx)))
    }))
}

fn render_gate_run<V: CardDetailHost>(
    card: &Card,
    run: &GateRun,
    board: &BoardState,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let summary = gate_summary(run, card.gate_failures);
    let mut box_el = div()
        .p(px(10.0))
        .rounded(px(10.0))
        .bg(c.surface2)
        .border_1()
        .border_color(c.border)
        .flex()
        .flex_col()
        .gap(px(6.0))
        .child(
            div()
                .flex()
                .items_center()
                .justify_between()
                .child(div().text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.muted).child(Label::new("Gates · deterministic")))
                .child(div().text_xs().text_color(c.fg).child(Label::new(summary))),
        );

    for (ix, step) in run.steps.iter().enumerate() {
        let (mark, mcolor) = match step.status {
            GateStatus::Passed => ("✓", c.ok),
            GateStatus::Failed => ("✕", c.err),
            GateStatus::Running => ("…", c.info),
            GateStatus::Pending => ("·", c.muted),
        };
        let cid = card.id.clone();
        let gname = step.name.clone();
        let show_out = step.status == GateStatus::Failed && step.output.is_some();
        box_el = box_el
            .child(
                div()
                    .flex()
                    .items_center()
                    .justify_between()
                    .gap(px(6.0))
                    .child(div().text_xs().font_weight(FontWeight::BOLD).text_color(mcolor).child(mark))
                    .child(div().flex_1().text_xs().text_color(c.fg).child(Label::new(step.name.clone())))
                    .children(step.duration_ms.map(|d| div().text_xs().text_color(c.muted).child(gate_duration(d))))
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
                    .p(px(8.0))
                    .rounded(px(8.0))
                    .bg(c.bg)
                    .font_family("JetBrains Mono")
                    .text_xs()
                    .text_color(c.fg)
                    .child(Label::new(out))
            }));
    }

    if !card.gate_history.is_empty() {
        let n = card.gate_history.len();
        box_el = box_el.child(
            Button::new("toggle_gate_history")
                .ghost()
                .label(format!("Previous runs ({n})"))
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

fn render_evidence_section<V: CardDetailHost>(
    card: &Card,
    board: &BoardState,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    div()
        .flex()
        .flex_col()
        .gap(px(4.0))
        .child(div().text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.muted).child(format!("EVIDENCE ({})", card.evidence.len())))
        .children(card.evidence.iter().enumerate().map(|(ix, ev)| {
            let cid = card.id.clone();
            let eid = ev.id.clone();
            let name = ev.path.rsplit(['/', '\\']).next().unwrap_or(&ev.path).to_string();
            let lbl = name.clone();
            Button::new(("ev_item", ix))
                .ghost()
                .label(lbl)
                .on_click(cx.listener(move |v, _, _, cx| v.on_open_evidence(cid.clone(), eid.clone(), name.clone(), cx)))
        }))
        .children(board.evidence_error.as_ref().map(|e| div().text_xs().text_color(c.err).child(e.clone())))
        .children(board.evidence_preview.as_ref().map(|pv| {
            let mut preview_box = div().p(px(8.0)).rounded(px(8.0)).bg(c.surface2).flex().flex_col().gap(px(4.0))
                .child(div().text_xs().font_weight(FontWeight::MEDIUM).text_color(c.fg).child(pv.name.clone()));
            if let Some(im) = &pv.image {
                preview_box = preview_box.child(img(Arc::clone(im)).max_w(px(360.0)).max_h(px(240.0)));
            } else if let Some(txt) = &pv.text {
                preview_box = preview_box.child(div().max_h(px(200.0)).font_family("JetBrains Mono").text_xs().text_color(c.muted).child(txt.clone()));
            }
            preview_box
        }))
}

fn render_verdicts_section(card: &Card, dark: bool) -> impl IntoElement {
    let c = theme_colors(dark);
    div()
        .flex()
        .flex_col()
        .gap(px(4.0))
        .child(div().text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.muted).child(format!("AGENT REVIEW ({})", card.verdicts.len())))
        .children(card.verdicts.iter().map(|v| {
            let who = match &v.by {
                Actor::Human => "Tú",
                Actor::Session { persona_id, .. } => persona_id.as_str(),
            };
            div()
                .p(px(8.0))
                .rounded(px(8.0))
                .bg(c.surface2)
                .text_xs()
                .text_color(c.fg)
                .child(format!("{:?} · {who}: {}", v.verdict, v.reason))
        }))
}

fn render_comments_section(card: &Card, dark: bool) -> impl IntoElement {
    let c = theme_colors(dark);
    div()
        .flex()
        .flex_col()
        .gap(px(4.0))
        .child(div().text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.muted).child(format!("COMMENTS ({})", card.comments.len())))
        .children(card.comments.iter().map(|cm| {
            div().p(px(8.0)).rounded(px(8.0)).bg(c.surface2).text_xs().text_color(c.fg).child(cm.text.clone())
        }))
}
