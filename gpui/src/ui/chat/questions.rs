//! Agent question sets in the chat (docs/features/clarify.md): a native form while pending, read-only after.
use super::question_block::{pending_question, readonly_question};
use super::question_inputs::QuestionInputs;
use crate::i18n::{fill, tr};
use crate::protocol::persona::PersonaSummary;
use crate::protocol::questions::{QuestionSet, QuestionSetStatus};
use crate::state::questions_state::QuestionsState;
use crate::theme::theme_colors;
use crate::ui::kit::{page_section, pill, pill_button, section_label, setting_row, PillSize, PillVariant, Tone};
use crate::ui::mascot::persona_mascot;
use crate::ui::request_card::RequestCard;
use gpui_kit::component::label::Label;
use gpui_kit::{px, AnyElement, Context, IntoElement, SharedString, Styled, Window};
use std::collections::HashMap;

pub trait QuestionsHost: Sized + 'static {
    fn on_pick_question_option(&mut self, set_id: String, question_id: String, option_id: String, cx: &mut Context<Self>);
    fn on_submit_questions(&mut self, set_id: String, window: &mut Window, cx: &mut Context<Self>);
    /// Opens the chat of the session that asked.
    fn on_open_questions(&mut self, set_id: String, window: &mut Window, cx: &mut Context<Self>);
}

/// Permissions page: every pending set, with a button to its chat (so questions are findable from anywhere).
pub fn questions_waiting_section<V: QuestionsHost>(state: &crate::state::app_state::AppState, dark: bool, cx: &mut Context<V>) -> Option<gpui_kit::Div> {
    let c = theme_colors(dark);
    let rows: Vec<AnyElement> = state
        .questions
        .pending()
        .map(|set| {
            let persona = state
                .personas
                .iter()
                .find(|p| p.id == set.persona_id)
                .map(|p| p.name.as_str())
                .or_else(|| crate::ui::sessions::loose::loose_persona_label(&set.persona_id))
                .unwrap_or(&set.persona_id);
            let detail = format!("{persona} · {}", fill(tr("{} questions"), &[&set.open_questions().count().to_string()]));
            let title = set.title.clone().unwrap_or_else(|| tr("Questions for you").to_string());
            let id = set.id.clone();
            let open = pill_button(SharedString::from(format!("open_questions_{}", set.id)), tr("Answer"), PillVariant::Outline)
                .on_click(cx.listener(move |v, _, window, cx| v.on_open_questions(id.clone(), window, cx)));
            setting_row(title, Some(detail.into()), Some(open.into_any_element()), c)
        })
        .collect();
    (!rows.is_empty()).then(|| page_section("Questions waiting", None, rows, c))
}

/// The cards of one session. Pending ones are pinned above the composer (they need you now, like permissions);
/// answered or expired ones replace the row of the tool_use that opened them, or go between the messages by date.
#[derive(Default)]
pub struct QuestionCards {
    by_tool_use: HashMap<String, (i64, AnyElement)>,
    pub trailing: Vec<(i64, AnyElement)>,
    pub pending: Vec<AnyElement>,
}

impl QuestionCards {
    pub fn take(&mut self, tool_use_id: &str) -> Option<AnyElement> {
        self.by_tool_use.remove(tool_use_id).map(|(_, el)| el)
    }

    pub fn contains(&self, tool_use_id: &str) -> bool {
        self.by_tool_use.contains_key(tool_use_id)
    }

    /// Saca los sets cuyo tool_use no está en la conversación: son huérfanos y van entre los mensajes por fecha.
    /// Lo que queda en `by_tool_use` sí tiene su fila y lo reclama `take` al pasar por ella.
    pub fn drain_orphans(&mut self, tool_ids: &std::collections::HashSet<String>) -> Vec<(i64, AnyElement)> {
        let mut v = std::mem::take(&mut self.trailing);
        let missing: Vec<String> = self
            .by_tool_use
            .keys()
            .filter(|id| !tool_ids.contains(id.as_str()))
            .cloned()
            .collect();
        for id in missing {
            if let Some(entry) = self.by_tool_use.remove(&id) {
                v.push(entry);
            }
        }
        v.sort_by_key(|(ts, _)| *ts);
        v
    }
}

/// Intercala huérfanos (ya por fecha) entre los mensajes por `ts`: lo que estaba pegado al final vuelve a su sitio.
pub fn interleave_orphans<T>(
    mut orphans: Vec<(i64, T)>,
    message_ts: &[i64],
    messages: Vec<T>,
) -> Vec<T> {
    debug_assert_eq!(message_ts.len(), messages.len());
    let mut out = Vec::with_capacity(orphans.len() + messages.len());
    let mut msgs = messages.into_iter();
    for ts in message_ts {
        while orphans.first().is_some_and(|(t, _)| *t <= *ts) {
            out.push(orphans.remove(0).1);
        }
        if let Some(m) = msgs.next() {
            out.push(m);
        }
    }
    for (_, el) in orphans {
        out.push(el);
    }
    out.extend(msgs);
    out
}

pub fn question_cards<V: QuestionsHost>(
    state: &QuestionsState,
    inputs: &QuestionInputs,
    session_id: &str,
    persona: Option<&PersonaSummary>,
    dark: bool,
    cx: &mut Context<V>,
) -> QuestionCards {
    let mut cards = QuestionCards::default();
    for set in state.for_session(session_id) {
        let card = question_card(set, state, inputs, persona, dark, cx);
        if set.status == QuestionSetStatus::Pending {
            cards.pending.push(card);
            continue;
        }
        match &set.tool_use_id {
            Some(id) => {
                cards.by_tool_use.insert(id.clone(), (set.created_at, card));
            }
            None => cards.trailing.push((set.created_at, card)),
        }
    }
    cards
}

fn status_pill(status: QuestionSetStatus, dark: bool) -> gpui_kit::Div {
    let (text, tone) = match status {
        QuestionSetStatus::Pending => ("Waiting for your answer", Tone::Warn),
        QuestionSetStatus::Answered => ("Answered", Tone::Ok),
        QuestionSetStatus::Expired => ("Expired", Tone::Neutral),
    };
    pill(tr(text), tone, PillSize::Small, theme_colors(dark))
}

pub fn question_card<V: QuestionsHost>(
    set: &QuestionSet,
    state: &QuestionsState,
    inputs: &QuestionInputs,
    persona: Option<&PersonaSummary>,
    dark: bool,
    cx: &mut Context<V>,
) -> AnyElement {
    let c = theme_colors(dark);
    let pending = set.status == QuestionSetStatus::Pending;
    let title = set.title.clone().unwrap_or_else(|| match persona {
        Some(p) => fill(tr("{} has questions for you"), &[&p.name]),
        None => tr("Questions for you").to_string(),
    });
    let open = set.open_questions().count();

    let mut body: Vec<AnyElement> = Vec::new();
    let mut group: Option<&str> = None;
    for q in &set.questions {
        if let Some(g) = q.group.as_deref().filter(|g| Some(*g) != group) {
            group = Some(g);
            body.push(section_label(g.to_string(), true, c).pt(px(6.0)).pl(px(4.0)).into_any_element());
        }
        body.push(if pending && q.decided.is_none() {
            pending_question(&set.id, q, &state.chosen(&set.id, q), inputs, dark, cx)
        } else {
            readonly_question(q, set.answers.as_ref().and_then(|a| a.get(&q.id)), dark)
        });
    }

    let summary = fill(tr("{} questions"), &[&open.to_string()]);
    let mut card = RequestCard::new(format!("questions_card_{}", set.id), title, pending).status(status_pill(set.status, dark));
    if let Some(p) = persona {
        card = card.leading(persona_mascot(p, 28.0, dark, None));
    }
    if let Some(s) = &set.subtitle {
        card = card.subtitle(Label::new(SharedString::from(s.clone())).text_color(c.muted));
    }
    card = card.subtitle(Label::new(SharedString::from(summary)).text_color(c.muted)).body(body);
    if pending {
        let set_id = set.id.clone();
        card = card.action(
            pill_button(SharedString::from(format!("questions_submit_{set_id}")), tr("Send answers"), PillVariant::Primary)
                .px(px(16.0))
                .on_click(cx.listener(move |v, _, window, cx| v.on_submit_questions(set_id.clone(), window, cx))),
        );
    }
    card.render(c)
}

#[cfg(test)]
mod orphan_tests {
    use super::*;
    use gpui_kit::{div, IntoElement};

    #[test]
    fn drain_orphans_keeps_inline_and_sorts_by_date() {
        let mut cards = QuestionCards::default();
        cards.trailing.push((20, div().into_any_element()));
        cards.trailing.push((10, div().into_any_element()));
        cards.by_tool_use.insert("t-missing".to_string(), (12, div().into_any_element()));
        cards.by_tool_use.insert("t-present".to_string(), (30, div().into_any_element()));
        let tool_ids: std::collections::HashSet<String> = ["t-present".to_string()].into_iter().collect();
        let orphans = cards.drain_orphans(&tool_ids);
        assert_eq!(orphans.len(), 3);
        let ts: Vec<i64> = orphans.iter().map(|(t, _)| *t).collect();
        assert_eq!(ts, vec![10, 12, 20]);
        assert!(cards.by_tool_use.contains_key("t-present"));
        assert!(!cards.by_tool_use.contains_key("t-missing"));
    }

    #[test]
    fn interleave_orphans_goes_by_date_not_at_the_end() {
        // Caducada (t=10) y respondida huérfana (t=12) con mensajes en t=5 y t=20:
        // van entre los mensajes, no al final.
        let out = interleave_orphans(vec![(10, "exp"), (12, "ans")], &[5, 20], vec!["s:1", "s:2"]);
        assert_eq!(out, vec!["s:1", "exp", "ans", "s:2"]);
        // Igual fecha que el mensaje: el huérfano va antes.
        let out = interleave_orphans(vec![(20, "exp")], &[20], vec!["s:2"]);
        assert_eq!(out, vec!["exp", "s:2"]);
        // Huérfano más nuevo que todo: queda al final, antes de los pendientes (que no entran aquí).
        let out = interleave_orphans(vec![(30, "exp")], &[5, 20], vec!["s:1", "s:2"]);
        assert_eq!(out, vec!["s:1", "s:2", "exp"]);
        // Sin huérfanos ni mensajes: identidad.
        let out: Vec<&str> = interleave_orphans(vec![], &[], vec![]);
        assert!(out.is_empty());
    }
}
