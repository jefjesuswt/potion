//! Mensajes que no escribiste tú: de otro agente, avisos de Potion y la tarjeta del veredicto
//! (docs/features/mensajes-del-sistema.md).
use super::feed::ChatFeedHost;
use crate::i18n::tr;
use crate::protocol::session::MessageFrom;
use crate::state::system_messages::{notice_parts, split_verdict, topic_label, Verdict, VerdictKind};
use crate::theme::{theme_colors, PotionColors};
use crate::ui::kit::{agent_bubble, card, pill, PillSize, Tone};
use crate::ui::markdown::markdown;
use crate::ui::mascot::mascot_for;
use gpui_kit::base::TestSupportExt;
use gpui_kit::component::label::Label;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{div, px, AnyElement, Context, InteractiveElement, IntoElement, ParentElement, StatefulInteractiveElement, Styled};

/// Burbuja de otro agente o aviso de Potion, según `from`.
pub fn render_from<V: ChatFeedHost>(host: &V, idx: usize, key: &str, from: &MessageFrom, text: &str, dark: bool, cx: &mut Context<V>) -> AnyElement {
    match from {
        MessageFrom::Agent { persona_id, .. } => render_agent_message(host, idx, persona_id, text, dark),
        MessageFrom::Potion { topic } => render_potion_notice(host, idx, key, topic, text, dark, cx),
        // Un `kind` que este cliente no conoce: tampoco es tuyo, así que va como aviso genérico.
        MessageFrom::Unknown => render_potion_notice(host, idx, key, "", text, dark, cx),
    }
}

/// El texto final del agente sin el JSON del veredicto, y el veredicto; mientras llega en streaming, tal cual.
pub fn agent_text(text: &str, streaming: bool) -> (String, Option<Verdict>) {
    match (!streaming).then(|| split_verdict(text)).flatten() {
        Some((before, verdict)) => (before, Some(verdict)),
        None => (text.to_string(), None),
    }
}

fn render_agent_message<V: ChatFeedHost>(host: &V, idx: usize, persona_id: &str, text: &str, dark: bool) -> AnyElement {
    let c = theme_colors(dark);
    let persona = host.personas().iter().find(|p| p.id == persona_id);
    let name = persona.map_or(persona_id, |p| p.name.as_str()).to_string();
    div()
        .id(("agent_message", idx))
        .w_full().flex().flex_col().items_start().gap(px(4.0))
        .child(div().flex().items_center().gap(px(6.0)).child(mascot_for(persona, 20.0, dark, None)).child(Label::new(name).text_color(c.muted)))
        .child(agent_bubble(markdown(format!("md_agent_{idx}"), text.to_string()), true, c))
        .test_support()
        .into_any_element()
}

fn render_potion_notice<V: ChatFeedHost>(host: &V, idx: usize, key: &str, topic: &str, text: &str, dark: bool, cx: &mut Context<V>) -> AnyElement {
    let c = theme_colors(dark);
    // Reusa el plegado de las filas de herramientas con una clave propia.
    let toggle_key = format!("notice:{key}");
    let expanded = host.is_tool_expanded(&toggle_key);
    let (first, rest) = notice_parts(text);
    div()
        .id(("potion_notice", idx))
        .w_full().flex().flex_col().items_center().gap(px(4.0)).cursor_pointer()
        .on_click(cx.listener(move |v, _, _, cx| v.on_toggle_tool(toggle_key.clone(), cx)))
        .child(
            div().max_w_full().flex().items_center().gap(px(6.0))
                .child(pill(tr(topic_label(topic)), Tone::Neutral, PillSize::Small, c))
                .child(div().min_w_0().when(!expanded, |d| d.truncate()).child(Label::new(first.to_string()).text_color(c.muted))),
        )
        .children((expanded && !rest.is_empty()).then(|| Label::new(rest.to_string()).text_color(c.muted)))
        .test_support()
        .into_any_element()
}

pub fn render_verdict_card(idx: usize, v: &Verdict, c: PotionColors) -> AnyElement {
    let tone = match v.kind {
        VerdictKind::Pass => Tone::Ok,
        VerdictKind::Fail => Tone::Err,
        VerdictKind::Blocked => Tone::Warn,
    };
    div()
        .id(("verdict_card", idx))
        .child(
            card(c.surface, 10.0, 10.0, true, c)
                .gap(px(6.0))
                .child(div().flex().child(pill(v.kind.label(), tone, PillSize::Small, c)))
                .children((!v.reason.is_empty()).then(|| Label::new(v.reason.clone()).text_color(c.fg))),
        )
        .test_support()
        .into_any_element()
}
