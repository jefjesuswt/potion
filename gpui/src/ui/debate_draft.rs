//! New-debate draft state, validation and goal labels (`docs/features/debates.md`, state 1).
use crate::i18n::{fill, tr};
use crate::protocol::debate::{DebateGoal, DebateGoalKind, StoredDebateGoal};
use crate::protocol::persona::PersonaSummary;
use crate::ui::debate_outcome_edit::OutcomeEditorState;
use crate::ui::sidebar_state::is_coordinator;
use gpui_kit::component::input::{InputEvent, InputState};
use gpui_kit::{App, AppContext, Context, Entity, Subscription, Window};
use std::collections::HashSet;

pub struct OptionInput {
    pub input: Entity<InputState>,
    _sub: Subscription,
}

pub struct DebateDraftState {
    pub goal_kind: DebateGoalKind,
    pub topic_input: Entity<InputState>,
    pub question_input: Entity<InputState>,
    pub option_inputs: Vec<OptionInput>,
    pub steer_input: Entity<InputState>,
    pub selected_personas: HashSet<String>,
    pub moderator_id: Option<String>,
    pub max_turns: u32,
    pub start_error: Option<String>,
    pub outcome_editor: Option<OutcomeEditorState>,
    pub outcome_error: Option<String>,
    pub outcome_busy: bool,
    pub raw_expanded: HashSet<String>,
    _question_sub: Subscription,
}

impl DebateDraftState {
    pub fn new<V: 'static>(window: &mut Window, cx: &mut Context<V>) -> Self {
        let topic_input = cx.new(|cx| InputState::new(window, cx).placeholder(tr("Debate topic…")));
        let question_input =
            cx.new(|cx| InputState::new(window, cx).placeholder(tr("What should come out of this?")));
        let question_sub = subscribe_change(&question_input, window, cx);
        let steer_input = cx.new(|cx| {
            InputState::new(window, cx).placeholder(tr("Write to reopen and steer the debate…"))
        });
        let option_inputs = (0..2).map(|i| new_option_input(i, window, cx)).collect();
        Self {
            goal_kind: DebateGoalKind::Choose,
            topic_input,
            question_input,
            option_inputs,
            steer_input,
            selected_personas: HashSet::new(),
            moderator_id: None,
            max_turns: 8,
            start_error: None,
            outcome_editor: None,
            outcome_error: None,
            outcome_busy: false,
            raw_expanded: HashSet::new(),
            _question_sub: question_sub,
        }
    }

    pub fn add_option<V: 'static>(&mut self, window: &mut Window, cx: &mut Context<V>) {
        if self.option_inputs.len() < 5 {
            let idx = self.option_inputs.len();
            self.option_inputs.push(new_option_input(idx, window, cx));
        }
    }

    pub fn remove_option(&mut self, index: usize, window: &mut Window, cx: &mut App) {
        if self.option_inputs.len() > 2 && index < self.option_inputs.len() {
            self.option_inputs.remove(index);
            self.refresh_option_placeholders(window, cx);
        }
    }

    pub fn option_values(&self, cx: &App) -> Vec<String> {
        self.option_inputs.iter().map(|o| o.input.read(cx).value().to_string()).collect()
    }

    pub fn reset_after_start<V: 'static>(&mut self, window: &mut Window, cx: &mut Context<V>) {
        self.topic_input.update(cx, |s, cx| s.set_value("", window, cx));
        self.question_input.update(cx, |s, cx| s.set_value("", window, cx));
        self.option_inputs = (0..2).map(|i| new_option_input(i, window, cx)).collect();
        self.start_error = None;
    }

    pub fn refresh_placeholders(&self, window: &mut Window, cx: &mut App) {
        self.topic_input.update(cx, |s, cx| s.set_placeholder(tr("Debate topic…"), window, cx));
        self.question_input
            .update(cx, |s, cx| s.set_placeholder(tr("What should come out of this?"), window, cx));
        self.steer_input.update(cx, |s, cx| {
            s.set_placeholder(tr("Write to reopen and steer the debate…"), window, cx)
        });
        self.refresh_option_placeholders(window, cx);
    }

    fn refresh_option_placeholders(&self, window: &mut Window, cx: &mut App) {
        for (i, opt) in self.option_inputs.iter().enumerate() {
            let ph = option_placeholder(i);
            opt.input.update(cx, |s, cx| s.set_placeholder(ph, window, cx));
        }
    }
}

fn option_placeholder(index: usize) -> String {
    fill(tr("Option {}"), &[&(index + 1).to_string()])
}

fn subscribe_change<V: 'static>(
    entity: &Entity<InputState>,
    window: &mut Window,
    cx: &mut Context<V>,
) -> Subscription {
    cx.subscribe_in(entity, window, |_, _, event, _, cx| {
        if matches!(event, InputEvent::Change) {
            cx.notify();
        }
    })
}

fn new_option_input<V: 'static>(
    index: usize,
    window: &mut Window,
    cx: &mut Context<V>,
) -> OptionInput {
    let ph = option_placeholder(index);
    let input = cx.new(|cx| InputState::new(window, cx).placeholder(ph));
    let sub = subscribe_change(&input, window, cx);
    OptionInput { input, _sub: sub }
}

pub fn goal_kind_label(kind: DebateGoalKind) -> &'static str {
    match kind {
        DebateGoalKind::Choose => tr("Choose between options"),
        DebateGoalKind::Decision => tr("Draft a decision"),
        DebateGoalKind::Cards => tr("Plan cards"),
        DebateGoalKind::Risks => tr("Find risks"),
    }
}

pub fn stored_goal_label(goal: &StoredDebateGoal) -> &'static str {
    match goal {
        StoredDebateGoal::Choose { .. } => goal_kind_label(DebateGoalKind::Choose),
        StoredDebateGoal::Decision { .. } => goal_kind_label(DebateGoalKind::Decision),
        StoredDebateGoal::Cards { .. } => goal_kind_label(DebateGoalKind::Cards),
        StoredDebateGoal::Risks { .. } => goal_kind_label(DebateGoalKind::Risks),
        StoredDebateGoal::Free => tr("Free discussion"),
    }
}

/// Returns the manual moderator id when the selected group has no coordinator (`None` otherwise).
pub fn resolved_moderator_id<'a>(
    selected: &[&'a PersonaSummary],
    chosen: Option<&str>,
) -> Option<&'a str> {
    if selected.len() < 2 || selected.iter().any(|p| is_coordinator(p)) {
        return None;
    }
    chosen
        .and_then(|id| selected.iter().find(|p| p.id == id).map(|p| p.id.as_str()))
        .or_else(|| selected.first().map(|p| p.id.as_str()))
}

/// Validates the New debate form and constructs the `DebateGoal` if every requirement is met.
pub fn build_goal(
    kind: DebateGoalKind,
    question: &str,
    options: &[String],
    project_dir: Option<&str>,
    selected_count: usize,
) -> Option<DebateGoal> {
    if selected_count < 2 {
        return None;
    }
    let q = question.trim();
    if q.is_empty() {
        return None;
    }
    if kind.needs_project_dir() && project_dir.is_none_or(|d| d.trim().is_empty()) {
        return None;
    }
    match kind {
        DebateGoalKind::Choose => {
            let cleaned: Vec<String> = options
                .iter()
                .map(|o| o.trim().to_string())
                .filter(|o| !o.is_empty())
                .collect();
            if !(2..=5).contains(&cleaned.len()) {
                return None;
            }
            Some(DebateGoal::Choose { question: q.to_string(), options: cleaned })
        }
        DebateGoalKind::Decision => Some(DebateGoal::Decision { question: q.to_string() }),
        DebateGoalKind::Cards => Some(DebateGoal::Cards { question: q.to_string() }),
        DebateGoalKind::Risks => Some(DebateGoal::Risks { question: q.to_string() }),
    }
}
