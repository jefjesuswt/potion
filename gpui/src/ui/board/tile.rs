use crate::i18n::tr;
use crate::protocol::board::{Card, CardStatus, VerdictValue};
use crate::protocol::models::{SessionState, SessionSummary};
use crate::protocol::persona::PersonaSummary;
use crate::state::pipeline::{
    gate_summary, pipeline_steps, retries_count, retry_level, RetryLevel, StepState,
};
use crate::theme::{theme_colors, PotionColors};
use crate::ui::icons::icon;
use crate::ui::mascot::mascot_avatar;
use gpui_kit::component::label::Label;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{
    div, px, AppContext, Context, Div, FontWeight, Hsla, InteractiveElement, IntoElement, ParentElement,
    Render, SharedString, StatefulInteractiveElement, Styled, Window,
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
            .text_xs()
            .text_color(gpui_kit::rgb(0xEDEEF1))
            .child(self.0.clone())
    }
}

pub trait CardTileHost: Sized + 'static {
    fn on_select_card(&mut self, card_id: String, cx: &mut Context<Self>);
    fn on_open_owner_chat(&mut self, session_id: String, window: &mut Window, cx: &mut Context<Self>);
}

/// Column title and status chip colors (Compose `BoardBits`): label, text, background.
pub fn status_style(status: CardStatus, c: PotionColors) -> (&'static str, Hsla, Hsla) {
    match status {
        CardStatus::Backlog => (tr("Backlog"), c.fg, c.surface3),
        CardStatus::Ready => (tr("Ready"), c.fg, c.surface3),
        CardStatus::InProgress => (tr("In progress"), c.fg, c.surface3),
        CardStatus::Review => (tr("Review"), c.info, c.info_bg),
        CardStatus::Verified => (tr("Verified"), c.ok, c.ok_bg),
        CardStatus::Done => (tr("Done"), c.ok, c.ok_bg),
        CardStatus::Blocked => (tr("Blocked"), c.err, c.err_bg),
    }
}

pub fn pill(text: impl Into<SharedString>, fg: Hsla, bg: Hsla) -> Div {
    div().flex_none().px(px(8.0)).py(px(2.0)).rounded_full().bg(bg).child(Label::new(text.into()).text_size(px(11.0)).font_weight(FontWeight::SEMIBOLD).text_color(fg))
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

pub fn render_card_tile<V: CardTileHost>(
    card: &Card,
    selected: bool,
    personas: &[PersonaSummary],
    sessions: &[SessionSummary],
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement + use<V> {
    let c = theme_colors(dark);
    let cid_click = card.id.clone();
    let cid_drag = card.id.clone();
    let retries = retries_count(card);
    let r_lvl = retry_level(retries);
    let (status_label, status_fg, status_bg) = status_style(card.status, c);
    let owner_session = card
        .owner_session_id
        .as_deref()
        .and_then(|oid| sessions.iter().find(|s| s.id == oid));

    let retry_chip = (r_lvl != RetryLevel::None).then(|| {
        let (fg, bg) = if r_lvl == RetryLevel::Alert { (c.err, c.err_bg) } else { (c.warn, c.warn_bg) };
        pill(format!("↻{retries}"), fg, bg).id("retries")
    });

    let pipeline = pipeline_steps(card).map(|steps| {
        let current = steps.iter().find(|(_, st)| matches!(st, StepState::Current | StepState::Failed)).map(|(l, _)| *l);
        let oid = card.owner_session_id.clone();
        let cid_pipe = card.id.clone();
        div()
            .id(SharedString::from(format!("pipeline_{}", card.id)))
            .flex()
            .items_center()
            .gap(px(4.0))
            .cursor_pointer()
            .on_click(cx.listener(move |v, _, window, cx| match oid.clone() {
                Some(sid) => v.on_open_owner_chat(sid, window, cx),
                None => v.on_select_card(cid_pipe.clone(), cx),
            }))
            .children(steps.iter().enumerate().flat_map(|(ix, (_, st))| {
                let color = match st {
                    StepState::Done => c.ok,
                    StepState::Current => c.info,
                    StepState::Failed => c.err,
                    StepState::Todo => c.muted,
                };
                let dot = div().size(px(8.0)).rounded_full().bg(color).into_any_element();
                let line = (ix > 0).then(|| div().w(px(10.0)).h(px(1.0)).bg(c.border).into_any_element());
                line.into_iter().chain(std::iter::once(dot))
            }))
            .children(current.map(|l| div().pl(px(6.0)).text_xs().font_weight(FontWeight::MEDIUM).text_color(c.info).child(l)))
            .child(div().flex_1())
            .children(retry_chip)
    });

    let people = if card.assignees.is_empty() {
        div().text_xs().text_color(c.muted).child(tr("Unassigned")).into_any_element()
    } else {
        div()
            .flex()
            .items_center()
            .children(card.assignees.iter().enumerate().map(|(i, pid)| {
                let color = personas.iter().find(|x| &x.id == pid).and_then(|x| x.color.as_deref());
                let live: Option<SessionState> = owner_session.filter(|s| &s.persona_id == pid).map(|s| s.state);
                div().when(i > 0, |d| d.ml(px(-6.0))).child(mascot_avatar(color, 22.0, dark, live))
            }))
            .into_any_element()
    };

    div()
        .id(SharedString::from(format!("card_tile_{}", card.id)))
        .cursor_pointer()
        .p(px(16.0))
        .rounded(px(20.0))
        .bg(if selected { c.surface3 } else { c.surface2 })
        .border_1()
        .border_color(if selected { c.focus } else { c.surface2 })
        .hover(move |s| s.border_color(c.border))
        .flex()
        .flex_col()
        .gap(px(12.0))
        .on_drag(DraggedCard(cid_drag), move |d, _, _, cx| {
            let title = d.0.clone();
            cx.new(|_| DragGhost(title))
        })
        .on_click(cx.listener(move |v, _, _, cx| v.on_select_card(cid_click.clone(), cx)))
        .child(
            div()
                .flex()
                .items_start()
                .gap(px(8.0))
                .child(div().flex_1().min_w_0().text_sm().font_weight(FontWeight::SEMIBOLD).text_color(c.fg).child(card.title.clone()))
                .child(pill(status_label, status_fg, status_bg)),
        )
        .children(card.feature.as_ref().map(|f| {
            div().flex().items_center().gap(px(6.0)).text_xs().text_color(c.muted).child(icon("map", 14.0, c.muted)).child(f.clone())
        }))
        .children(pipeline)
        .children(card.gate_run.as_ref().map(|gr| Label::new(gate_summary(gr, card.gate_failures)).text_xs().text_color(c.muted)))
        .child(
            div()
                .flex()
                .items_center()
                .justify_between()
                .gap(px(8.0))
                .child(people)
                .child(div().min_w_0().truncate().text_xs().text_color(c.muted).child(evidence_note(card))),
        )
}
