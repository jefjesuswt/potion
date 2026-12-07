use super::arena::{render_arena_section, ArenaHost};
use super::detail_actions::{render_move_and_actions, render_steer_section};
use super::evidence::render_evidence_section;
use super::gates::render_gate_run;
use super::inputs::BoardInputs;
use super::tile::status_pill;
use crate::i18n::tr;
use crate::protocol::board::{Card, CardStatus, VerdictValue};
use crate::protocol::models::SessionSummary;
use crate::protocol::persona::PersonaSummary;
use crate::state::board_state::{actor_name, can_direct_done, project_name, steer_target, BoardState};
use crate::theme::theme_colors;
use crate::ui::kit::{
    self, icon_button, pill, pill_button, pill_input, section_label, IconFill, PillSize,
    PillVariant, Tone,
};
use crate::ui::mascot::persona_mascot;
use gpui_kit::component::input::Input;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement,
    StatefulInteractiveElement, Styled, Window,
};

pub trait CardDetailHost: ArenaHost {
    fn board_inputs(&self) -> &BoardInputs;
    fn on_close_detail(&mut self, cx: &mut Context<Self>);
    fn on_move_card(&mut self, card_id: String, to: CardStatus, cx: &mut Context<Self>);
    fn on_block_card(&mut self, card_id: String, window: &mut Window, cx: &mut Context<Self>);
    fn on_cancel_block(&mut self, cx: &mut Context<Self>);
    fn on_toggle_assign_picker(&mut self, open: bool, cx: &mut Context<Self>);
    fn on_toggle_assignee(&mut self, card_id: String, persona_id: String, cx: &mut Context<Self>);
    fn on_toggle_review_picker(&mut self, open: bool, cx: &mut Context<Self>);
    fn on_request_review(
        &mut self,
        card_id: String,
        persona_id: String,
        persona_name: String,
        window: &mut Window,
        cx: &mut Context<Self>,
    );
    fn on_rerun_gate(&mut self, card_id: String, gate: String, cx: &mut Context<Self>);
    fn on_toggle_gate_output(&mut self, gate: String, cx: &mut Context<Self>);
    fn on_toggle_gate_history(&mut self, cx: &mut Context<Self>);
    fn on_open_evidence(&mut self, card_id: String, evidence_id: String, name: String, cx: &mut Context<Self>);
    fn on_close_evidence(&mut self, cx: &mut Context<Self>);
    fn on_open_evidence_external(&mut self, url: String, cx: &mut Context<Self>);
    fn on_pick_verdict(&mut self, verdict: Option<VerdictValue>, cx: &mut Context<Self>);
    fn on_submit_verdict(
        &mut self,
        card_id: String,
        verdict: VerdictValue,
        evidence_id: String,
        window: &mut Window,
        cx: &mut Context<Self>,
    );
    fn on_reverify_card(
        &mut self,
        card_id: String,
        session_id: String,
        actor: String,
        window: &mut Window,
        cx: &mut Context<Self>,
    );
    fn on_make_rule(&mut self, card_id: String, mistake: String, window: &mut Window, cx: &mut Context<Self>);
    fn on_add_comment(&mut self, card_id: String, window: &mut Window, cx: &mut Context<Self>);
    /// Escribe al owner en su turno (steer) desde el detalle (feature steer-desde-la-tarjeta).
    fn on_steer_worker(&mut self, card_id: String, window: &mut Window, cx: &mut Context<Self>);
    fn on_archive_card(&mut self, card_id: String, cx: &mut Context<Self>);
    fn on_unarchive_card(&mut self, card_id: String, cx: &mut Context<Self>);
}

pub fn render_card_detail<V: CardDetailHost>(
    host: &V,
    card: &Card,
    board: &BoardState,
    personas: &[PersonaSummary],
    sessions: &[SessionSummary],
    width: f32,
    dark: bool,
    cx: &mut Context<V>,
) -> gpui_kit::Div {
    let c = theme_colors(dark);
    let cid_comment = card.id.clone();
    let cid_done = card.id.clone();
    let cid_archive = card.id.clone();
    let cid_unarchive = card.id.clone();
    let project = project_name(&card.project_dir).to_string();
    let short_id: String = card.id.chars().take(8).collect();
    let people: Vec<&PersonaSummary> = card
        .assignees
        .iter()
        .filter_map(|id| personas.iter().find(|p| &p.id == id))
        .collect();

    div()
        .w(px(width))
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
                .child(div().flex_1().min_w_0().truncate().text_color(c.muted).child(format!("{short_id} · {project}")))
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
                .child(div().font_weight(FontWeight::MEDIUM).text_color(c.fg).child(card.title.clone()))
                .children((!people.is_empty()).then(|| {
                    div()
                        .flex()
                        .items_center()
                        .gap(px(8.0))
                        .child(div().flex().children(people.iter().enumerate().map(|(i, p)| {
                            div().when(i > 0, |d| d.ml(px(-6.0))).child(persona_mascot(p, 22.0, dark, None))
                        })))
                        .child(div().text_color(c.muted).child(people.iter().map(|p| p.name.as_str()).collect::<Vec<_>>().join(", ")))
                }))
                .children((!card.body.is_empty()).then(|| div().text_color(c.fg).child(card.body.clone())))
                .children(card.blocked_reason.as_ref().map(|r| kit::card(c.err_bg, 14.0, 14.0, false, c).text_color(c.err).child(r.clone())))
                .children(card.archived_at.is_none().then(|| render_move_and_actions(host, card, board, personas, dark, cx)))
                .children(card.gate_run.as_ref().map(|gr| render_gate_run(card, gr, board, dark, cx)))
                .child(render_arena_section(card, board, personas, dark, cx))
                .children(steer_target(card, sessions).map(|target| {
                    let name = personas
                        .iter()
                        .find(|p| p.id == target.persona_id)
                        .map(|p| p.name.as_str())
                        .unwrap_or("worker");
                    render_steer_section(host, card, board, name, dark, cx)
                }))
                .child(render_evidence_section(card, dark, cx))
                .child(render_verdicts_section(card, personas, dark, cx))
                .child(render_comments_section(card, personas, dark, cx)),
        )
        .children(((card.status == CardStatus::Verified || can_direct_done(card))).then(|| {
            div()
                .px(px(16.0))
                .pt(px(10.0))
                .border_t_1()
                .border_color(c.border)
                .child(
                    pill_button("mark_done_btn", tr("Mark done"), PillVariant::Primary)
                        .w_full()
                        .on_click(cx.listener(move |v, _, _, cx| {
                            v.on_move_card(cid_done.clone(), CardStatus::Done, cx);
                        })),
                )
        }))
        // Archivo de tarjetas: en done se archiva a mano; la archivada vuelve a done.
        .children(card.archived_at.is_some().then(|| {
            div().px(px(16.0)).pt(px(10.0)).child(
                pill_button("unarchive_btn", tr("Unarchive"), PillVariant::Primary)
                    .w_full()
                    .on_click(cx.listener(move |v, _, _, cx| {
                        v.on_unarchive_card(cid_unarchive.clone(), cx);
                    })),
            )
        }))
        .children((card.archived_at.is_none() && card.status == CardStatus::Done).then(|| {
            div().px(px(16.0)).pt(px(10.0)).child(
                pill_button("archive_btn", tr("Archive"), PillVariant::Outline)
                    .w_full()
                    .on_click(cx.listener(move |v, _, _, cx| {
                        v.on_archive_card(cid_archive.clone(), cx);
                    })),
            )
        }))
        .child(
            div()
                .p(px(16.0))
                .flex()
                .items_center()
                .gap(px(8.0))
                .child(pill_input(Input::new(&host.board_inputs().comment), 44.0, None, c).flex_1())
                .child(
                    icon_button("send_comment_btn", "send", 44.0, IconFill::Primary, false, c)
                        .on_click(cx.listener(move |v, _, window, cx| v.on_add_comment(cid_comment.clone(), window, cx))),
                ),
        )
}

fn render_verdicts_section<V: CardDetailHost>(
    card: &Card,
    personas: &[PersonaSummary],
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    div()
        .flex()
        .flex_col()
        .gap(px(8.0))
        .child(section_label(format!("{} ({})", tr("Agent review"), card.verdicts.len()), true, c))
        .children(card.verdicts.iter().enumerate().map(|(ix, v)| {
            let who = actor_name(&v.by, personas).to_string();
            let tone = match v.verdict {
                VerdictValue::PASS => Tone::Ok,
                VerdictValue::FAIL => Tone::Err,
                VerdictValue::BLOCKED => Tone::Warn,
            };
            let cid = card.id.clone();
            let reason = v.reason.clone();
            kit::card(c.surface2, 14.0, 14.0, false, c)
                .gap(px(6.0))
                .child(div().flex().items_center().gap(px(8.0)).child(pill(format!("{:?}", v.verdict), tone, PillSize::Small, c)).child(div().text_color(c.muted).child(who)))
                .child(div().text_color(c.fg).child(v.reason.clone()))
                .children((v.verdict == VerdictValue::FAIL).then(|| {
                    div()
                        .id(("verdict_rule", ix))
                        .cursor_pointer()
                        .text_color(c.muted)
                        .on_click(cx.listener(move |h, _, window, cx| h.on_make_rule(cid.clone(), reason.clone(), window, cx)))
                        .child(tr("Turn into rule"))
                }))
        }))
}

fn render_comments_section<V: CardDetailHost>(
    card: &Card,
    personas: &[PersonaSummary],
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    div()
        .flex()
        .flex_col()
        .gap(px(8.0))
        .child(section_label(format!("{} ({})", tr("Comments"), card.comments.len()), true, c))
        .children(card.comments.iter().enumerate().map(|(ix, cm)| {
            let who = actor_name(&cm.by, personas).to_string();
            let cid = card.id.clone();
            let txt = cm.text.clone();
            kit::card(c.surface2, 14.0, 14.0, false, c)
                .gap(px(4.0))
                .child(div().text_color(c.muted).child(who))
                .child(div().text_color(c.fg).child(cm.text.clone()))
                .child(
                    div()
                        .id(("comment_rule", ix))
                        .cursor_pointer()
                        .text_color(c.muted)
                        .on_click(cx.listener(move |h, _, window, cx| h.on_make_rule(cid.clone(), txt.clone(), window, cx)))
                        .child(tr("Turn into rule")),
                )
        }))
}
