use crate::protocol::models::{PermissionDecision, PermissionRequest, SessionSummary};
use crate::protocol::persona::PersonaSummary;
use crate::protocol::session::TurnOutcome;
use crate::state::transcript::{Transcript, TranscriptItem};
use crate::theme::theme_colors;
use crate::ui::mascot::mascot_avatar;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::text::TextView;
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement,
    StatefulInteractiveElement, Styled,
};

pub trait ChatFeedHost: Sized + 'static {
    fn on_stop_session(&mut self, session_id: String, cx: &mut Context<Self>);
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
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let color_id = persona.and_then(|p| p.color.as_deref());
    let persona_name = persona.map(|p| p.name.as_str()).unwrap_or("Asistente");

    let header = div()
        .flex()
        .items_center()
        .justify_between()
        .px(px(16.0))
        .py(px(10.0))
        .border_b_1()
        .border_color(c.border)
        .bg(c.surface)
        .child(
            div()
                .flex()
                .items_center()
                .gap(px(10.0))
                .child(mascot_avatar(color_id, 28.0, dark, session.map(|s| s.state)))
                .child(
                    div()
                        .flex()
                        .flex_col()
                        .child(
                            div()
                                .text_sm()
                                .font_weight(FontWeight::SEMIBOLD)
                                .text_color(c.fg)
                                .child(session.map(|s| s.title.clone()).unwrap_or_else(|| format!("Nuevo chat con {persona_name}"))),
                        )
                        .child(
                            div()
                                .text_xs()
                                .text_color(c.muted)
                                .child(session.map(|s| format!("{persona_name} · {:?}", s.state)).unwrap_or_else(|| persona_name.to_string())),
                        ),
                ),
        )
        .children(session.filter(|s| s.state.is_live()).map(|s| {
            let sid = s.id.clone();
            Button::new("stop_session")
                .danger()
                .label("Detener")
                .on_click(cx.listener(move |view, _, _, cx| view.on_stop_session(sid.clone(), cx)))
        }));

    let items = transcript.map(|t| t.items.as_slice()).unwrap_or(&[]);
    let feed = div()
        .id("chat_feed_scroll")
        .flex_1()
        .overflow_y_scroll()
        .p(px(16.0))
        .flex()
        .flex_col()
        .gap(px(10.0))
        .children(items.is_empty().then(|| {
            div()
                .py(px(32.0))
                .text_sm()
                .text_color(c.muted)
                .child(format!("Escribe un mensaje para empezar con {persona_name}."))
        }))
        .children(items.iter().enumerate().map(|(idx, item)| render_item(idx, item, dark)));

    let mut perm_items = Vec::with_capacity(permissions.len());
    for (ix, p) in permissions.iter().enumerate() {
        perm_items.push(render_permission(ix, p, dark, cx));
    }
    let perm_cards = div()
        .flex()
        .flex_col()
        .gap(px(6.0))
        .px(px(16.0))
        .children(perm_items);

    div()
        .flex_1()
        .min_h_0()
        .flex()
        .flex_col()
        .child(header)
        .child(feed)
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
                    .max_w(px(640.0))
                    .px(px(14.0))
                    .py(px(10.0))
                    .rounded(px(18.0))
                    .bg(c.bubble_me)
                    .text_sm()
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
                        .max_w(px(720.0))
                        .px(px(14.0))
                        .py(px(10.0))
                        .rounded(px(18.0))
                        .bg(c.surface)
                        .border_1()
                        .border_color(c.border)
                        .flex()
                        .flex_col()
                        .gap(px(4.0))
                        .child(TextView::markdown(md_id, text.clone()))
                        .children(streaming.then(|| div().text_xs().text_color(c.muted).child("Escribiendo..."))),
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
                TurnOutcome::Success => "Turno completado",
                TurnOutcome::Error => "Turno con error",
                TurnOutcome::Interrupted => "Turno interrumpido",
            };
            div()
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
        .child(div().text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.warn).child(format!("Permiso requerido: {tool}")))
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
                        .label("Permitir")
                        .on_click(cx.listener(move |view, _, _, cx| {
                            view.on_respond_permission(rid_allow.clone(), PermissionDecision::Allow, false, cx);
                        })),
                )
                .children(p.can_remember.then(|| {
                    Button::new(("perm_remember", ix))
                        .outline()
                        .label("Permitir siempre")
                        .on_click(cx.listener(move |view, _, _, cx| {
                            view.on_respond_permission(rid_rem.clone(), PermissionDecision::Allow, true, cx);
                        }))
                }))
                .child(
                    Button::new(("perm_deny", ix))
                        .danger()
                        .label(if p.default_to_no { "Denegar (recomendado)" } else { "Denegar" })
                        .on_click(cx.listener(move |view, _, _, cx| {
                            view.on_respond_permission(rid_deny.clone(), PermissionDecision::Deny, false, cx);
                        })),
                ),
        )
}
