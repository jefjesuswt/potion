use super::stick_to_bottom::{render_jump_to_latest, StickToBottom};
use crate::i18n::tr;
use crate::protocol::models::{PermissionDecision, PermissionRequest, SessionSummary};
use crate::protocol::persona::PersonaSummary;
use crate::protocol::session::{TurnOutcome, UserMessageMode};
use crate::state::session_activity::SessionActivity;
use crate::state::transcript::{Transcript, TranscriptItem};
use crate::theme::theme_colors;
use crate::ui::sessions::loose::agent_name;
use crate::ui::kit::{
    agent_bubble, card, list_row, page_column, pill, pill_button, user_bubble, Density, PillSize,
    PillVariant, Tone, READING_WIDTH,
};
use crate::ui::markdown::markdown;
use crate::ui::mascot::{animated_mascot_for, MascotState};
use crate::ui::request_card::RequestCard;
use gpui_kit::base::TestSupportExt;
use gpui_kit::component::label::Label;
use gpui_kit::component::Sizable;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement, ScrollEvent,
    SharedString, StatefulInteractiveElement, Styled,
};

pub trait ChatFeedHost: crate::ui::permissions::PermissionReplyHost {
    fn chat_scroll(&self) -> &StickToBottom;
    fn on_chat_scroll_up(&mut self, cx: &mut Context<Self>);
    fn on_jump_to_latest(&mut self, cx: &mut Context<Self>);
    fn is_tool_expanded(&self, tool_use_id: &str) -> bool;
    fn on_toggle_tool(&mut self, tool_use_id: String, cx: &mut Context<Self>);
    fn on_interrupt_with_text(&mut self, text: String, cx: &mut Context<Self>);
    /// Para poner nombre y mascota a los mensajes de otros agentes.
    fn personas(&self) -> &[PersonaSummary] { &[] }
}

#[allow(clippy::too_many_arguments)]
pub fn render_chat_feed<V: ChatFeedHost>(
    host: &V,
    session: Option<&SessionSummary>,
    persona: Option<&PersonaSummary>,
    transcript: Option<&Transcript>,
    activity: Option<SessionActivity>,
    permissions: &[PermissionRequest],
    mut questions: super::questions::QuestionCards,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let persona_name = agent_name(persona, session.map(|s| s.persona_id.as_str()), tr("Assistant"));
    let is_busy = session.is_some_and(|s| s.state.is_busy());

    let items = transcript.map(|t| t.items.as_slice()).unwrap_or(&[]);
    let pending_questions = std::mem::take(&mut questions.pending);
    let feed = div()
        .id("chat_feed_scroll")
        .flex_1()
        .overflow_y_scroll()
        .track_scroll(&host.chat_scroll().handle)
        .on_scroll(cx.listener(|v, ev: &ScrollEvent, window, cx| {
            if f32::from(ev.delta.pixel_delta(window.line_height()).y) > 0.0 {
                v.on_chat_scroll_up(cx);
            }
        }))
        .px(px(24.0)).py(px(20.0)).flex().flex_col().items_center()
        .child(column()
        .children(items.is_empty().then(|| {
            div().py(px(32.0)).text_center().text_color(c.muted)
                .child(format!("{} {persona_name}.", tr("Write a message to start with")))
        }))
        .children(items.iter().enumerate().map(|(idx, item)| {
            let turn_ended_after = items[idx + 1..].iter().any(|i| matches!(i, TranscriptItem::TurnEnded { .. }));
            match item {
                // A question set replaces the row of the tool_use that opened it (docs/features/clarify.md).
                TranscriptItem::Tool { tool_use_id, .. } => questions
                    .take(tool_use_id)
                    .unwrap_or_else(|| render_item(host, idx, item, is_busy, turn_ended_after, dark, cx)),
                _ => render_item(host, idx, item, is_busy, turn_ended_after, dark, cx),
            }
        }))
        .children(questions.into_trailing())
        .children(activity.filter(|a| matches!(a, SessionActivity::Thinking | SessionActivity::Starting)).map(|act| {
            let key = format!("chat_thinking:{}", session.map_or("draft", |s| s.id.as_str()));
            div()
                .id("chat_thinking_row")
                .w_full().flex().items_center().gap(px(10.0)).py(px(4.0))
                .child(animated_mascot_for(key, persona, 28.0, dark, MascotState::from_activity(act)))
                .child(Label::new(crate::i18n::fill(tr("{} is thinking…"), &[persona_name])).text_color(c.muted))
                .test_support()
        })));

    let feed_wrap = div()
        .relative().flex_1().min_h_0().flex().flex_col()
        .child(feed)
        .children(host.chat_scroll().show_jump_button().then(|| {
            render_jump_to_latest(is_busy, c, |v, cx| v.on_jump_to_latest(cx), cx)
        }));

    let mut perm_items = Vec::with_capacity(permissions.len());
    for (ix, p) in permissions.iter().enumerate() {
        perm_items.push(render_permission(ix, p, persona, dark, cx));
    }
    let perm_cards = div().px(px(24.0)).flex().justify_center().child(column().children(perm_items));
    // Pending question sets: pinned above the composer with their own scroll (docs/features/clarify.md).
    let question_panel = (!pending_questions.is_empty()).then(|| {
        div()
            .id("questions_pending_scroll")
            .flex_none().max_h(px(620.0)).overflow_y_scroll().px(px(24.0)).pt(px(8.0))
            // A column: in a row, align-items stretch keeps the child as tall as the box and nothing scrolls.
            .flex().flex_col().items_center()
            .child(column().children(pending_questions))
    });

    div().flex_1().min_h_0().flex().flex_col().child(feed_wrap).children(question_panel).child(perm_cards)
}

fn render_item<V: ChatFeedHost>(
    host: &V,
    idx: usize,
    item: &TranscriptItem,
    is_busy: bool,
    turn_ended_after: bool,
    dark: bool,
    cx: &mut Context<V>,
) -> gpui_kit::AnyElement {
    let c = theme_colors(dark);
    match item {
        TranscriptItem::User { from: Some(from), key, text, .. } => super::system_messages::render_from(host, idx, key, from, text, dark, cx),
        TranscriptItem::User { text, mode, .. } => {
            let bubble = user_bubble(Label::new(text.clone()).text_color(c.on_bubble_me), 620.0, c);
            // A queued message stops being "Queued" once a turn has ended after it: the hub has delivered it.
            if *mode == UserMessageMode::Steer || (*mode == UserMessageMode::Queue && turn_ended_after) {
                return bubble.into_any_element();
            }
            let can_interrupt = *mode == UserMessageMode::Queue && is_busy && !turn_ended_after;
            let (badge, tone) = if *mode == UserMessageMode::Queue { (tr("Queued"), Tone::Warn) } else { (tr("Interrupt"), Tone::Neutral) };
            let queued_text = text.clone();
            let header = div()
                .flex()
                .items_center()
                .gap(px(6.0))
                .child(pill(badge, tone, PillSize::Small, c))
                .children(can_interrupt.then(|| {
                    pill_button(("interrupt_queued", idx), tr("Interrupt"), PillVariant::Outline)
                        .small()
                        .on_click(cx.listener(move |v, _, _, cx| v.on_interrupt_with_text(queued_text.clone(), cx)))
                }));
            div().w_full().flex().flex_col().items_end().gap(px(4.0)).child(header).child(bubble).into_any_element()
        }
        TranscriptItem::Agent { message_id, text, streaming, .. } => {
            let md_id = format!("md_{message_id}_{idx}");
            let (text, verdict) = super::system_messages::agent_text(text, *streaming);
            agent_bubble(div().children((!text.is_empty()).then(|| markdown(md_id, text))), false, c)
                .children(streaming.then(|| div().text_color(c.muted).child(tr("Writing…"))))
                .children(verdict.map(|v| super::system_messages::render_verdict_card(idx, &v, c)))
                .into_any_element()
        }
        TranscriptItem::Tool { tool_use_id, name, summary, result, is_error, output, .. } => {
            render_tool_row(host, tool_use_id, name, summary, result.as_deref(), output.as_deref(), *is_error, dark, cx)
        }
        TranscriptItem::TurnEnded { outcome, cost_usd, context_tokens, .. } => {
            let label = match outcome {
                TurnOutcome::Success => tr("Turn finished"),
                TurnOutcome::Error => tr("Turn failed"),
                TurnOutcome::Interrupted => tr("Turn interrupted"),
            };
            div()
                .w_full()
                .text_center()
                .text_color(c.muted)
                .child(format!("{label} · ${cost_usd:.4} · {context_tokens} ctx"))
                .into_any_element()
        }
        TranscriptItem::Failure { message, .. } => div()
            .px(px(12.0))
            .py(px(8.0))
            .rounded(px(10.0))
            .bg(c.err_bg)
            .text_color(c.err)
            .child(message.clone())
            .into_any_element(),
    }
}

#[allow(clippy::too_many_arguments)]
fn render_tool_row<V: ChatFeedHost>(
    host: &V,
    tool_use_id: &str,
    name: &str,
    summary: &str,
    result: Option<&str>,
    output: Option<&str>,
    is_error: bool,
    dark: bool,
    cx: &mut Context<V>,
) -> gpui_kit::AnyElement {
    let c = theme_colors(dark);
    let expanded = host.is_tool_expanded(tool_use_id);
    let body = output.or(result);
    let (badge_c, badge_lbl) = if is_error {
        (c.err, "Error")
    } else if body.is_some() {
        (c.ok, "OK")
    } else {
        (c.info, tr("running"))
    };
    let toggle_lbl = tr(if expanded { "Collapse" } else { "Show result" });
    let id_toggle = tool_use_id.to_string();
    let header = list_row(SharedString::from(format!("tool_row_{tool_use_id}")), Density::Compact, false, true, c)
        .on_click(cx.listener(move |v, _, _, cx| v.on_toggle_tool(id_toggle.clone(), cx)))
        .child(div().size(px(8.0)).flex_none().rounded_full().bg(badge_c))
        .child(
            div().flex_1().min_w_0().when(!expanded, |d| d.truncate()).child(
                Label::new(SharedString::from(format!("{name} · {summary}")))
                    .font_family(crate::theme::FONT_MONO)
                    .text_color(c.fg),
            ),
        )
        .child(Label::new(badge_lbl).font_weight(FontWeight::MEDIUM).text_color(badge_c))
        .children(body.is_some().then(|| Label::new(toggle_lbl).text_color(c.muted)));

    let out_c = if is_error { c.err } else { c.muted };
    card(c.surface2, 10.0, 4.0, true, c)
        .child(header)
        .children(expanded.then_some(body).flatten().map(|text| {
            div()
                .id(SharedString::from(format!("tool_output_{tool_use_id}")))
                .max_h(px(240.0))
                .overflow_y_scroll()
                .flex()
                .flex_col()
                .mt(px(4.0))
                .mx(px(4.0))
                .mb(px(4.0))
                .p(px(8.0))
                .rounded(px(8.0))
                .bg(c.bg)
                .font_family(crate::theme::FONT_MONO)
                .text_color(out_c)
                .child(Label::new(SharedString::from(text.to_string())).font_family(crate::theme::FONT_MONO).text_color(out_c))
        }))
        .into_any_element()
}

fn render_permission<V: ChatFeedHost>(
    ix: usize,
    p: &PermissionRequest,
    persona: Option<&PersonaSummary>,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement + use<V> {
    let c = theme_colors(dark);
    let rid_allow = p.request_id.clone();
    let rid_rem = p.request_id.clone();
    let rid_deny = p.request_id.clone();
    let tool = p.display_name.as_deref().unwrap_or(&p.tool_name);
    let who = agent_name(persona, Some(&p.persona_id), tr("The agent"));
    let title = crate::i18n::fill(tr("{} wants to use {}"), &[who, tool]);

    let mut body: Vec<gpui_kit::AnyElement> = Vec::new();
    if let Some(d) = &p.description {
        body.push(div().child(d.clone()).into_any_element());
    }
    body.push(
        div().w_full().px(px(12.0)).py(px(10.0)).rounded(px(10.0)).bg(c.bg).font_family(crate::theme::FONT_MONO).child(p.input_summary.clone()).into_any_element(),
    );
    if let Some(impact) = &p.impact {
        body.push(div().id(SharedString::from(format!("perm_impact_{}", p.request_id))).text_color(c.warn).font_weight(FontWeight::MEDIUM).child(impact.clone()).test_support().into_any_element());
    }
    if let Some(r) = &p.decision_reason {
        body.push(div().font_weight(FontWeight::MEDIUM).child(format!("{}: {r}", tr("Reason"))).into_any_element());
    }
    if let Some(path) = &p.blocked_path {
        body.push(div().child(format!("{}: {path}", tr("Path"))).into_any_element());
    }

    // The safe choice is the primary one: Deny when the hub recommends saying no.
    let (allow_v, deny_v) = if p.default_to_no { (PillVariant::Outline, PillVariant::Primary) } else { (PillVariant::Primary, PillVariant::Outline) };
    let allow = pill_button(("perm_allow", ix), tr("Allow"), allow_v).on_click(cx.listener(move |view, _, _, cx| {
        view.on_respond_permission(rid_allow.clone(), PermissionDecision::Allow, false, cx);
    }));
    let deny = pill_button(("perm_deny", ix), if p.default_to_no { tr("Deny (recommended)") } else { tr("Deny") }, deny_v).on_click(cx.listener(move |view, _, _, cx| {
        view.on_respond_permission(rid_deny.clone(), PermissionDecision::Deny, false, cx);
    }));
    let mut card = RequestCard::new(format!("permission_card_{}", p.request_id), title, true)
        .leading(animated_mascot_for(format!("perm_mascot:{}", p.request_id), persona, 36.0, dark, MascotState::WaitingPermission))
        .body(body)
        .action(allow);
    if p.can_remember {
        card = card.action(pill_button(("perm_remember", ix), tr("Always allow"), PillVariant::Outline).on_click(cx.listener(move |view, _, _, cx| {
            view.on_respond_permission(rid_rem.clone(), PermissionDecision::Allow, true, cx);
        })));
    }
    card.action(deny).render(c)
}

/// The centered reading column shared by transcript and permission cards.
pub fn column() -> gpui_kit::Div {
    page_column(READING_WIDTH).gap(px(12.0))
}
