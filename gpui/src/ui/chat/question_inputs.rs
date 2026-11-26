//! Note fields of pending question sets. They need a window to exist, so they are created lazily while rendering.
use crate::i18n::tr;
use crate::state::questions_state::QuestionsState;
use gpui_kit::component::input::InputState;
use gpui_kit::{AppContext, Context, Entity, Window};
use std::collections::HashMap;

#[derive(Default)]
pub struct QuestionInputs {
    notes: HashMap<String, Entity<InputState>>,
}

fn key(set_id: &str, question_id: &str) -> String {
    format!("{set_id}/{question_id}")
}

impl QuestionInputs {
    /// One note field per open question of every pending set.
    pub fn ensure<V: 'static>(&mut self, state: &QuestionsState, window: &mut Window, cx: &mut Context<V>) {
        for set in state.pending() {
            for q in set.open_questions() {
                let k = key(&set.id, &q.id);
                if self.notes.contains_key(&k) {
                    continue;
                }
                let placeholder = if q.is_open() { tr("Your answer") } else { tr("Note (optional) or your own answer") };
                let input = cx.new(|cx| InputState::new(window, cx).placeholder(placeholder));
                self.notes.insert(k, input);
            }
        }
    }

    pub fn note(&self, set_id: &str, question_id: &str) -> Option<&Entity<InputState>> {
        self.notes.get(&key(set_id, question_id))
    }

    /// Current text of a note field (empty if it does not exist).
    pub fn note_text<V>(&self, set_id: &str, question_id: &str, cx: &Context<V>) -> String {
        self.note(set_id, question_id).map(|i| i.read(cx).value().to_string()).unwrap_or_default()
    }
}
