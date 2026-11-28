use crate::i18n::tr;
use crate::protocol::models::{PermissionDecision, PermissionRequest, SessionState, SessionSummary};
use crate::ui::mascot::mascot_for;
use crate::ui::request_card::RequestCard;
use crate::protocol::persona::PersonaSummary;
use crate::protocol::session::TurnOutcome;
use crate::state::transcript::{Transcript, TranscriptItem};
use crate::theme::theme_colors;
use crate::ui::kit::{agent_bubble, page_column, pill_button, user_bubble, PillVariant, READING_WIDTH};
use crate::ui::markdown::markdown;
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement,
    StatefulInteractiveElement, Styled,
};

pub trait ChatFeedHost: Sized + 'static {
    fn on_respond_permission(
        &mut self,
        request_id: String,
        decision: PermissionDecision,
        remember: bool,
        cx: &mut Context<Self>,
    );
}

#[allow(clippy::too_many_arguments)]
pub fn render_chat_feed<V: ChatFeedHost>(
    session: Option<&SessionSummary>,
    persona: Option<&PersonaSummary>,
    transcript: Option<&Transcript>,
    permissions: &[PermissionRequest],
    mut questions: super::questions::QuestionCards,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let persona_name = persona.map(|p| p.name.as_str()).unwrap_or(tr("Assistant"));
    let _ = session;

    let items = transcript.map(|t| t.items.as_slice()).unwrap_or(&[]);
    let pending_questions = std::mem::take(&mut questions.pending);
    let feed = div()
        .id("chat_feed_scroll")
        .flex_1()
        .overflow_y_scroll()
        .px(px(24.0))
        .py(px(20.0))
        .flex()
        .flex_col()
        .items_center()
        .child(column()
        .children(items.is_empty().then(|| {
            div()
                .py(px(32.0))
                .text_center()
                .text_sm()
                .text_color(c.muted)
                .child(format!("{} {persona_name}.", tr("Write a message to start with")))
        }))
        .children(items.iter().enumerate().map(|(idx, item)| match item {
            // A question set replaces the row of the tool_use that opened it (docs/features/clarify.md).
            TranscriptItem::Tool { tool_use_id, .. } => questions.take(tool_use_id).unwrap_or_else(|| render_item(idx, item, dark)),
            _ => render_item(idx, item, dark),
        }))
        .children(questions.into_trailing()));

    let mut perm_items = Vec::with_capacity(permissions.len());
    for (ix, p) in permissions.iter().enumerate() {
        perm_items.push(render_permission(ix, p, persona, dark, cx));
    }
    let perm_cards = div().px(px(24.0)).flex().justify_center().child(column().children(perm_items));
    // Pending question sets: pinned above the composer with their own scroll (docs/features/clarify.md).
    let question_panel = (!pending_questions.is_empty()).then(|| {
        div()
            .id("questions_pending_scroll")
            .flex_none()
            .max_h(px(620.0))
            .overflow_y_scroll()
            .px(px(24.0))
            .pt(px(8.0))
            // A column: in a row, align-items stretch keeps the child as tall as the box and nothing scrolls.
            .flex()
            .flex_col()
            .items_center()
            .child(column().children(pending_questions))
    });

    div()
        .flex_1()
        .min_h_0()
        .flex()
        .flex_col()
        .child(feed)
        .children(question_panel)
        .child(perm_cards)
}

fn render_item(idx: usize, item: &TranscriptItem, dark: bool) -> gpui_kit::AnyElement {
    let c = theme_colors(dark);
    match item {
        TranscriptItem::User { text, .. } => user_bubble(text.clone(), 620.0, c).text_base().into_any_element(),
        TranscriptItem::Agent {
            message_id,
            text,
            streaming,
            ..
        } => {
            let md_id = format!("md_{message_id}_{idx}");
            agent_bubble(markdown(md_id, text.clone()), false, c)
                .text_size(px(15.0))
                .children(streaming.then(|| div().text_xs().text_color(c.muted).child(tr("Writing…"))))
                .into_any_element()
        }
        TranscriptItem::Tool {
            name,
            summary,
            result,
            is_error,
            ..
        } => {
            let badge_c = if *is_error {
                c.err
            } else if result.is_some() {
                c.ok
            } else {
                c.warn
            };
            let badge_lbl = if *is_error {
                "Error"
            } else if result.is_some() {
                "OK"
            } else {
                "..."
            };
            div()
                .px(px(10.0))
                .py(px(6.0))
                .rounded(px(10.0))
                .bg(c.surface2)
                .border_1()
                .border_color(c.border)
                .flex()
                .items_center()
                .justify_between()
                .gap(px(8.0))
                .child(div().text_xs().text_color(c.fg).truncate().child(format!("{name} · {summary}")))
                .child(div().text_xs().font_weight(FontWeight::MEDIUM).text_color(badge_c).child(badge_lbl))
                .into_any_element()
        }
        TranscriptItem::TurnEnded {
            outcome,
            cost_usd,
            context_tokens,
            ..
        } => {
            let label = match outcome {
                TurnOutcome::Success => tr("Turn finished"),
                TurnOutcome::Error => tr("Turn failed"),
                TurnOutcome::Interrupted => tr("Turn interrupted"),
            };
            div()
                .w_full()
                .text_center()
                .text_xs()
                .text_color(c.muted)
                .child(format!("{label} · ${cost_usd:.4} · {context_tokens} ctx"))
                .into_any_element()
        }
        TranscriptItem::Failure { message, .. } => div()
            .px(px(12.0))
            .py(px(8.0))
            .rounded(px(10.0))
            .bg(c.err_bg)
            .text_xs()
            .text_color(c.err)
            .child(message.clone())
            .into_any_element(),
    }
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
    let who = persona.map_or(tr("The agent"), |p| p.name.as_str());
    let title = crate::i18n::fill(tr("{} wants to use {}"), &[who, tool]);

    let mut body: Vec<gpui_kit::AnyElement> = Vec::new();
    if let Some(d) = &p.description {
        body.push(div().text_sm().child(d.clone()).into_any_element());
    }
    body.push(
        div().w_full().px(px(12.0)).py(px(10.0)).rounded(px(10.0)).bg(c.bg).font_family(crate::theme::FONT_MONO).text_sm().child(p.input_summary.clone()).into_any_element(),
    );
    if let Some(r) = &p.decision_reason {
        body.push(div().text_xs().font_weight(FontWeight::MEDIUM).child(format!("{}: {r}", tr("Reason"))).into_any_element());
    }
    if let Some(path) = &p.blocked_path {
        body.push(div().text_xs().child(format!("{}: {path}", tr("Path"))).into_any_element());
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
        .leading(mascot_for(persona, 36.0, dark, Some(SessionState::WaitingPermission)))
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
