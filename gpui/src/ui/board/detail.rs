use crate::i18n::{fill, tr};
use super::arena::{render_arena_section, ArenaHost};
use super::evidence::render_evidence_section;
use crate::protocol::board::{Actor, Card, CardStatus, GateRun, GateStatus, VerdictValue};
use crate::protocol::persona::PersonaSummary;
use crate::state::board_state::BoardState;
use crate::state::pipeline::{gate_duration, gate_summary};
use crate::theme::theme_colors;
use super::tile::status_pill;
use crate::ui::kit::{self, icon_button, pill, pill_input, section, section_label, segment, IconFill, PillSize, SegmentLook, Tone};
use crate::ui::mascot::persona_mascot;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, InputState};
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, px, Context, Entity, FontWeight, InteractiveElement, IntoElement, ParentElement,
    StatefulInteractiveElement, Styled, Window,
};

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
    let project = card.project_dir.rsplit('/').find(|p| !p.is_empty()).unwrap_or(&card.project_dir).to_string();
    let short_id: String = card.id.chars().take(8).collect();
    let people: Vec<&PersonaSummary> = card.assignees.iter().filter_map(|id| personas.iter().find(|p| &p.id == id)).collect();

    div()
        .w(px(460.0))
        .h_full()
        .flex_none()
        .bg(c.surface)
        .border_l_1()
        .border_color(c.border)
        .flex()
        .flex_col()
        .child(
            div()
                .px(px(20.0))
                .pt(px(16.0))
                .flex()
                .items_center()
                .gap(px(12.0))
                .child(
                    icon_button("close_card_detail", "back", 44.0, IconFill::Surface, false, c)
                        .on_click(cx.listener(|v, _, _, cx| v.on_close_detail(cx))),
                )
                .child(div().flex_1().min_w_0().truncate().text_sm().text_color(c.muted).child(format!("{short_id} · {project}")))
                .child(status_pill(card.status, c)),
        )
        .child(
            div()
                .id("card_detail_scroll")
                .flex_1()
                .min_h_0()
                .overflow_y_scroll()
                .px(px(20.0))
                .py(px(18.0))
                .flex()
                .flex_col()
                .gap(px(16.0))
                .child(div().text_2xl().font_weight(FontWeight::SEMIBOLD).text_color(c.fg).child(card.title.clone()))
                .children((!people.is_empty()).then(|| {
                    div()
                        .flex()
                        .items_center()
                        .gap(px(8.0))
                        .child(div().flex().children(people.iter().enumerate().map(|(i, p)| {
                            div().when(i > 0, |d| d.ml(px(-6.0))).child(persona_mascot(p, 22.0, dark, None))
                        })))
                        .child(div().text_sm().text_color(c.muted).child(people.iter().map(|p| p.name.as_str()).collect::<Vec<_>>().join(", ")))
                }))
                .children((!card.body.is_empty()).then(|| div().text_base().text_color(c.fg).child(card.body.clone())))
                .children(card.blocked_reason.as_ref().map(|r| kit::card(c.err_bg, 14.0, 14.0, false, c).text_sm().text_color(c.err).child(r.clone())))
                .child(render_move_row(card, cx))
                .children(card.gate_run.as_ref().map(|gr| render_gate_run(card, gr, board, dark, cx)))
                .child(render_arena_section(card, board, personas, dark, cx))
                .child(render_evidence_section(card, board, dark, cx))
                .child(render_verdicts_section(card, dark))
                .child(render_comments_section(card, dark)),
        )
        .child(
            div()
                .p(px(16.0))
                .flex()
                .items_center()
                .gap(px(8.0))
                .child(pill_input(Input::new(host.comment_input()), 44.0, None, c).flex_1())
                .child(
                    icon_button("send_comment_btn", "send", 44.0, IconFill::Primary, false, c)
                        .on_click(cx.listener(move |v, _, window, cx| v.on_add_comment(cid_comment.clone(), window, cx))),
                ),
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
    div().flex().flex_wrap().gap(px(8.0)).children(cols.into_iter().enumerate().map(|(ix, (st, lbl))| {
        let cid = card.id.clone();
        segment(("move_col", ix), tr(lbl), card.status == st, SegmentLook::Filled, None)
            .on_click(cx.listener(move |v, _, _, cx| v.on_move_card(cid.clone(), st, cx)))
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
    let mut box_el = section(tr("Gates · deterministic"), c)
        .child(
            div()
                .flex()
                .items_center()
                .justify_between()
                .child(div().text_sm().text_color(c.fg).child(Label::new(summary))),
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
                    .font_family(crate::theme::FONT_MONO)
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

fn render_verdicts_section(card: &Card, dark: bool) -> impl IntoElement {
    let c = theme_colors(dark);
    div()
        .flex()
        .flex_col()
        .gap(px(8.0))
        .child(section_label(format!("{} ({})", tr("Agent review"), card.verdicts.len()), true, c))
        .children(card.verdicts.iter().map(|v| {
            let who = match &v.by {
                Actor::Human => tr("You"),
                Actor::Session { persona_id, .. } => persona_id.as_str(),
            };
            let tone = match v.verdict {
                VerdictValue::PASS => Tone::Ok,
                VerdictValue::FAIL => Tone::Err,
                VerdictValue::BLOCKED => Tone::Warn,
            };
            kit::card(c.surface2, 14.0, 14.0, false, c)
                .gap(px(6.0))
                .child(div().flex().items_center().gap(px(8.0)).child(pill(format!("{:?}", v.verdict), tone, PillSize::Small, c)).child(div().text_sm().text_color(c.muted).child(who.to_string())))
                .child(div().text_sm().text_color(c.fg).child(v.reason.clone()))
        }))
}

fn render_comments_section(card: &Card, dark: bool) -> impl IntoElement {
    let c = theme_colors(dark);
    div()
        .flex()
        .flex_col()
        .gap(px(8.0))
        .child(section_label(format!("{} ({})", tr("Comments"), card.comments.len()), true, c))
        .children(card.comments.iter().map(|cm| kit::card(c.surface2, 14.0, 14.0, false, c).text_sm().text_color(c.fg).child(cm.text.clone())))
}
