//! Agent question sets in the chat (docs/features/clarify.md): a native form while pending, read-only after.
use super::question_block::{chip, pending_question, readonly_question};
use super::question_inputs::QuestionInputs;
use crate::i18n::{fill, tr};
use crate::protocol::persona::PersonaSummary;
use crate::protocol::questions::{QuestionSet, QuestionSetStatus};
use crate::state::questions_state::QuestionsState;
use crate::theme::theme_colors;
use crate::ui::mascot::persona_mascot;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::label::Label;
use gpui_kit::{div, px, AnyElement, Context, FontWeight, InteractiveElement, IntoElement, ParentElement, SharedString, Styled, Window};
use std::collections::HashMap;

pub trait QuestionsHost: Sized + 'static {
    fn on_pick_question_option(&mut self, set_id: String, question_id: String, option_id: String, cx: &mut Context<Self>);
    fn on_submit_questions(&mut self, set_id: String, window: &mut Window, cx: &mut Context<Self>);
    /// Opens the chat of the session that asked.
    fn on_open_questions(&mut self, set_id: String, window: &mut Window, cx: &mut Context<Self>);
}

/// Permissions page: every pending set, with a button to its chat (so questions are findable from anywhere).
pub fn questions_waiting_section<V: QuestionsHost>(state: &crate::state::app_state::AppState, dark: bool, cx: &mut Context<V>) -> Option<gpui_kit::Div> {
    let rows: Vec<AnyElement> = state
        .questions
        .pending()
        .map(|set| {
            let persona = state.personas.iter().find(|p| p.id == set.persona_id).map(|p| p.name.as_str()).unwrap_or(&set.persona_id);
            let detail = format!("{persona} · {}", fill(tr("{} questions"), &[&set.open_questions().count().to_string()]));
            let title = set.title.clone().unwrap_or_else(|| tr("Questions for you").to_string());
            let id = set.id.clone();
            let open = Button::new(SharedString::from(format!("open_questions_{}", set.id)))
                .outline()
                .rounded(px(999.0))
                .label(tr("Answer"))
                .on_click(cx.listener(move |v, _, window, cx| v.on_open_questions(id.clone(), window, cx)));
            crate::ui::phase4_layout::setting_row(title, Some(detail.into()), Some(open.into_any_element()), dark)
        })
        .collect();
    (!rows.is_empty()).then(|| crate::ui::phase4_layout::page_section("Questions waiting", None, rows, dark))
}

/// The cards of one session. Pending ones are pinned above the composer (they need you now, like permissions);
/// answered or expired ones replace the row of the tool_use that opened them, or go at the end.
#[derive(Default)]
pub struct QuestionCards {
    by_tool_use: HashMap<String, AnyElement>,
    pub trailing: Vec<AnyElement>,
    pub pending: Vec<AnyElement>,
}

impl QuestionCards {
    pub fn take(&mut self, tool_use_id: &str) -> Option<AnyElement> {
        self.by_tool_use.remove(tool_use_id)
    }

    /// Cards whose tool_use row is not in the transcript go to the end.
    pub fn into_trailing(mut self) -> Vec<AnyElement> {
        self.trailing.extend(self.by_tool_use.into_values());
        self.trailing
    }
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
                cards.by_tool_use.insert(id.clone(), card);
            }
            None => cards.trailing.push(card),
        }
    }
    cards
}

fn status_chip(status: QuestionSetStatus, dark: bool) -> gpui_kit::Div {
    let c = theme_colors(dark);
    match status {
        QuestionSetStatus::Pending => chip("Waiting for your answer", c.warn, c.warn_bg),
        QuestionSetStatus::Answered => chip("Answered", c.ok, c.ok_bg),
        QuestionSetStatus::Expired => chip("Expired", c.muted, c.surface3),
    }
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
            body.push(div().pt(px(6.0)).pl(px(4.0)).child(Label::new(SharedString::from(g.to_uppercase())).text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.muted)).into_any_element());
        }
        body.push(if pending && q.decided.is_none() {
            pending_question(&set.id, q, &state.chosen(&set.id, q), inputs, dark, cx)
        } else {
            readonly_question(q, set.answers.as_ref().and_then(|a| a.get(&q.id)), dark)
        });
    }

    let header = div()
        .flex()
        .items_center()
        .gap(px(10.0))
        .pt(px(6.0))
        .children(persona.map(|p| persona_mascot(p, 28.0, dark, None)))
        .child(div().flex_1().min_w_0().child(Label::new(SharedString::from(title)).text_base().font_weight(FontWeight::SEMIBOLD)))
        .child(status_chip(set.status, dark));
    let summary = fill(tr("{} questions"), &[&open.to_string()]);

    let set_id = set.id.clone();
    div()
        .id(SharedString::from(format!("questions_card_{}", set.id)))
        .w_full()
        .flex()
        .flex_col()
        .gap(px(10.0))
        .p(px(16.0))
        .rounded(px(20.0))
        .bg(c.surface)
        .border_1()
        .border_color(if pending { c.warn } else { c.border })
        .child(header)
        .children(set.subtitle.as_ref().map(|s| Label::new(SharedString::from(s.clone())).text_sm().text_color(c.muted)))
        .child(Label::new(SharedString::from(summary)).text_xs().text_color(c.muted))
        .children(body)
        .children(pending.then(|| {
            div().pt(px(4.0)).flex().justify_end().child(
                Button::new(SharedString::from(format!("questions_submit_{set_id}")))
                    .primary()
                    .rounded(px(999.0))
                    .px(px(16.0))
                    .label(tr("Send answers"))
                    .on_click(cx.listener(move |v, _, window, cx| v.on_submit_questions(set_id.clone(), window, cx))),
            )
        }))
        .into_any_element()
}
