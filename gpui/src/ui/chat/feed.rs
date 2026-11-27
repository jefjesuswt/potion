use crate::i18n::tr;
use crate::protocol::models::{PermissionDecision, PermissionRequest, SessionSummary};
use crate::protocol::persona::PersonaSummary;
use crate::protocol::session::TurnOutcome;
use crate::state::transcript::{Transcript, TranscriptItem};
use crate::theme::theme_colors;
use gpui_kit::component::button::{Button, ButtonVariants};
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
        perm_items.push(render_permission(ix, p, dark, cx));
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
        TranscriptItem::User { text, .. } => div()
            .flex()
            .justify_end()
            .child(
                div()
                    .max_w(px(620.0))
                    .px(px(16.0))
                    .py(px(10.0))
                    .rounded(px(20.0))
                    .bg(c.bubble_me)
                    .text_base()
                    .text_color(c.on_bubble_me)
                    .child(text.clone()),
            )
            .into_any_element(),
        TranscriptItem::Agent {
            message_id,
            text,
            streaming,
            ..
        } => {
            let md_id = format!("md_{message_id}_{idx}");
            div()
                .flex()
                .justify_start()
                .child(
                    div()
                        .w_full()
                        .text_size(px(15.0))
                        .flex()
                        .flex_col()
                        .gap(px(4.0))
                        .child(markdown(md_id, text.clone()))
                        .children(streaming.then(|| div().text_xs().text_color(c.muted).child(tr("Writing…")))),
                )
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
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement + use<V> {
    let c = theme_colors(dark);
    let rid_allow = p.request_id.clone();
    let rid_rem = p.request_id.clone();
    let rid_deny = p.request_id.clone();
    let tool = p.display_name.as_deref().unwrap_or(&p.tool_name);

    div()
        .p(px(12.0))
        .rounded(px(12.0))
        .bg(c.warn_bg)
        .border_1()
        .border_color(c.warn)
        .flex()
        .flex_col()
        .gap(px(6.0))
        .child(div().text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.warn).child(format!("{}: {tool}", tr("Permission needed"))))
        .child(div().text_xs().text_color(c.fg).child(p.input_summary.clone()))
        .children(p.decision_reason.as_ref().map(|r| div().text_xs().text_color(c.muted).child(r.clone())))
        .child(
            div()
                .flex()
                .items_center()
                .gap(px(8.0))
                .child(
                    Button::new(("perm_allow", ix))
                        .primary()
                        .label(tr("Allow"))
                        .on_click(cx.listener(move |view, _, _, cx| {
                            view.on_respond_permission(rid_allow.clone(), PermissionDecision::Allow, false, cx);
                        })),
                )
                .children(p.can_remember.then(|| {
                    Button::new(("perm_remember", ix))
                        .outline()
                        .label(tr("Always allow"))
                        .on_click(cx.listener(move |view, _, _, cx| {
                            view.on_respond_permission(rid_rem.clone(), PermissionDecision::Allow, true, cx);
                        }))
                }))
                .child(
                    Button::new(("perm_deny", ix))
                        .danger()
                        .label(if p.default_to_no { tr("Deny (recommended)") } else { tr("Deny") })
                        .on_click(cx.listener(move |view, _, _, cx| {
                            view.on_respond_permission(rid_deny.clone(), PermissionDecision::Deny, false, cx);
                        })),
                ),
        )
}

/// The centered reading column shared by transcript and permission cards (Compose: 860dp).
pub fn column() -> gpui_kit::Div {
    div().w_full().max_w(px(860.0)).flex().flex_col().gap(px(12.0))
}
