use super::pipeline_strip::render_pipeline_strip;
use crate::i18n::tr;
use crate::protocol::board::{Card, CardStatus, VerdictValue};
use crate::protocol::models::{PermissionRequest, SessionState, SessionSummary};
use crate::protocol::persona::PersonaSummary;
use crate::state::pipeline::{card_needs_you, gate_summary, StepState};
use crate::state::questions_state::QuestionsState;
use crate::theme::{theme_colors, PotionColors};
use crate::ui::icons::icon;
use crate::ui::kit::{breathing_glow, pill, PillSize, Tone};
use crate::ui::mascot::mascot_for;
use gpui_kit::base::{TestSupportExt, TestTextExt};
use gpui_kit::component::label::Label;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{
    div, px, AnyElement, AppContext, Context, FontWeight, InteractiveElement, IntoElement,
    ParentElement, Render, SharedString, StatefulInteractiveElement, Styled, Window,
};

#[derive(Clone)]
pub struct DraggedCard(pub String);

struct DragGhost(String);
impl Render for DragGhost {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .px(px(10.0))
            .py(px(6.0))
            .rounded(px(8.0))
            .bg(gpui_kit::rgb(0x1E1F22))
            .text_color(gpui_kit::rgb(0xEDEEF1))
            .child(self.0.clone())
    }
}

pub trait CardTileHost: Sized + 'static {
    fn on_select_card(&mut self, card_id: String, window: &mut Window, cx: &mut Context<Self>);
    fn on_open_owner_chat(&mut self, session_id: String, window: &mut Window, cx: &mut Context<Self>);
}

/// Column title and status pill tone (Compose `BoardBits`).
pub fn status_style(status: CardStatus) -> (&'static str, Tone) {
    match status {
        CardStatus::Backlog => (tr("Backlog"), Tone::Neutral),
        CardStatus::Ready => (tr("Ready"), Tone::Neutral),
        CardStatus::InProgress => (tr("In progress"), Tone::Neutral),
        CardStatus::Review => (tr("Review"), Tone::Info),
        CardStatus::Verified => (tr("Verified"), Tone::Ok),
        CardStatus::Done => (tr("Done"), Tone::Ok),
        CardStatus::Blocked => (tr("Blocked"), Tone::Err),
    }
}

/// The card's status as a small pill.
pub fn status_pill(status: CardStatus, c: PotionColors) -> gpui_kit::Div {
    let (label, tone) = status_style(status);
    pill(label, tone, PillSize::Small, c)
}

fn evidence_note(card: &Card) -> String {
    let n = card.evidence.len();
    let base = match n {
        0 => tr("no evidence").to_string(),
        1 => tr("1 evidence").to_string(),
        _ => format!("{n} {}", tr("evidence")),
    };
    match card.verdicts.last() {
        Some(v) if v.verdict == VerdictValue::PASS => format!("{base} · PASS"),
        Some(v) if v.verdict == VerdictValue::FAIL => format!("{base} · FAIL"),
        _ if card.status == CardStatus::Review => format!("{base} · {}", tr("waiting review")),
        _ => base,
    }
}

#[allow(clippy::too_many_arguments)]
pub fn render_card_tile<V: CardTileHost>(
    card: &Card,
    selected: bool,
    personas: &[PersonaSummary],
    sessions: &[SessionSummary],
    permissions: &[PermissionRequest],
    questions: &QuestionsState,
    prev_steps: Option<[StepState; 4]>,
    step_gens: [u32; 4],
    compact_strip: bool,
    dark: bool,
    cx: &mut Context<V>,
) -> AnyElement {
    let c = theme_colors(dark);
    let cid_click = card.id.clone();
    let cid_drag = card.id.clone();
    let owner_session = card
        .owner_session_id
        .as_deref()
        .and_then(|oid| sessions.iter().find(|s| s.id == oid));
    let needs_you = card_needs_you(card, sessions, permissions, questions);

    let pipeline = render_pipeline_strip(
        card,
        personas,
        sessions,
        prev_steps,
        step_gens,
        compact_strip,
        c,
        cx,
    );

    let people = if card.assignees.is_empty() {
        div().text_color(c.muted).child(tr("Unassigned")).into_any_element()
    } else {
        div()
            .flex()
            .items_center()
            .children(card.assignees.iter().enumerate().map(|(i, pid)| {
                let who = personas.iter().find(|x| &x.id == pid);
                let live: Option<SessionState> = owner_session.filter(|s| &s.persona_id == pid).map(|s| s.state);
                div().when(i > 0, |d| d.ml(px(-6.0))).child(mascot_for(who, 22.0, dark, live))
            }))
            .into_any_element()
    };

    let mut tile = div()
        .id(SharedString::from(format!("card_tile_{}", card.id)))
        .w_full()
        .min_w_0()
        .cursor_pointer()
        .p(px(14.0))
        .rounded(px(20.0))
        .bg(if selected { c.surface3 } else { c.surface2 })
        .flex()
        .flex_col()
        .gap(px(10.0))
        .on_drag(DraggedCard(cid_drag), move |d, _, _, cx| {
            let title = d.0.clone();
            cx.new(|_| DragGhost(title))
        })
        .on_click(cx.listener(move |v, _, window, cx| v.on_select_card(cid_click.clone(), window, cx)))
        .child(
            div()
                .w_full()
                .min_w_0()
                .flex()
                .items_start()
                .gap(px(8.0))
                .child(div().flex_1().min_w_0().font_weight(FontWeight::MEDIUM).text_color(c.fg).child(card.title.clone()).test_text(card.title.clone()))
                .child(status_pill(card.status, c)),
        )
        .children(needs_you.map(|reason| {
            div()
                .flex()
                .items_center()
                .child(
                    pill(reason.label(), Tone::Warn, PillSize::Small, c)
                        .id("card_needs_you")
                        .test_support(),
                )
        }))
        .children(card.feature.as_ref().map(|f| {
            div().min_w_0().flex().items_center().gap(px(6.0)).text_color(c.muted).child(icon("map", 14.0, c.muted)).child(div().min_w_0().truncate().child(f.clone()))
        }))
        .children(pipeline)
        .children(card.gate_run.as_ref().map(|gr| {
            div().min_w_0().overflow_hidden().child(Label::new(gate_summary(gr, card.gate_failures)).text_color(c.muted))
        }))
        .child(
            div()
                .w_full()
                .min_w_0()
                .flex()
                .items_center()
                .justify_between()
                .gap(px(8.0))
                .child(people)
                .child(div().min_w_0().truncate().text_color(c.muted).child(evidence_note(card))),
        );

    if needs_you.is_some() {
        tile = tile.border(px(1.5)).border_color(c.warn);
        let glow_id = SharedString::from(format!("card_needs_glow_{}", card.id));
        breathing_glow(glow_id, tile, c.warn).into_any_element()
    } else {
        tile.border_1()
            .border_color(if selected { c.focus } else { c.surface2 })
            .hover(move |s| s.border_color(c.border))
            .test_support()
            .into_any_element()
    }
}
