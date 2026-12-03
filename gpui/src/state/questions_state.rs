//! Agent question sets and the user's unsent choices (docs/features/clarify.md).
use crate::protocol::questions::{
    OTHER_OPTION_ID, Question, QuestionAnswer, QuestionSet, QuestionSetStatus,
};
use std::collections::{BTreeMap, HashMap};

#[derive(Debug, Default, Clone)]
pub struct QuestionsState {
    /// Newest first.
    pub sets: Vec<QuestionSet>,
    /// set id → question id → chosen option ids. Missing = the recommended option.
    choices: HashMap<String, HashMap<String, Vec<String>>>,
}

impl QuestionsState {
    pub fn upsert(&mut self, set: QuestionSet) {
        if set.status != QuestionSetStatus::Pending {
            self.choices.remove(&set.id);
        }
        match self.sets.iter_mut().find(|s| s.id == set.id) {
            Some(existing) => *existing = set,
            None => {
                self.sets.push(set);
                self.sets.sort_by(|a, b| b.created_at.cmp(&a.created_at));
            }
        }
    }

    pub fn merge(&mut self, list: Vec<QuestionSet>) {
        for s in list {
            self.upsert(s);
        }
    }

    pub fn pending(&self) -> impl Iterator<Item = &QuestionSet> {
        self.sets.iter().filter(|s| s.status == QuestionSetStatus::Pending)
    }

    pub fn pending_for(&self, session_id: &str) -> usize {
        self.pending().filter(|s| s.session_id == session_id).count()
    }

    /// Oldest first, as they appear in the chat.
    pub fn for_session(&self, session_id: &str) -> Vec<&QuestionSet> {
        let mut v: Vec<_> = self.sets.iter().filter(|s| s.session_id == session_id).collect();
        v.reverse();
        v
    }

    pub fn get(&self, set_id: &str) -> Option<&QuestionSet> {
        self.sets.iter().find(|s| s.id == set_id)
    }

    /// What is marked now: the user's choice or, untouched, the recommended option.
    pub fn chosen(&self, set_id: &str, q: &Question) -> Vec<String> {
        if let Some(c) = self.choices.get(set_id).and_then(|m| m.get(&q.id)) {
            return c.clone();
        }
        q.options.iter().filter(|o| o.recommended == Some(true)).map(|o| o.id.clone()).take(1).collect()
    }

    /// Radio: picks the option. Checkbox: toggles it.
    pub fn toggle(&mut self, set_id: &str, q: &Question, option_id: &str) {
        let mut current = self.chosen(set_id, q);
        if q.is_multiple() {
            if let Some(ix) = current.iter().position(|o| o == option_id) {
                current.remove(ix);
            } else {
                current.push(option_id.to_string());
            }
        } else {
            current = vec![option_id.to_string()];
        }
        self.choices.entry(set_id.to_string()).or_default().insert(q.id.clone(), current);
    }

    /// Everything to send in one `questions.answer`; `note` reads each question's note field.
    pub fn answers(&self, set: &QuestionSet, note: impl Fn(&str) -> String) -> BTreeMap<String, QuestionAnswer> {
        set.open_questions()
            .filter_map(|q| {
                let note = note(&q.id).trim().to_string();
                let mut options = self.chosen(&set.id, q);
                // "Other" without text says nothing: drop it rather than have the hub reject the set.
                if note.is_empty() {
                    options.retain(|o| o != OTHER_OPTION_ID);
                }
                (!options.is_empty() || !note.is_empty()).then(|| (q.id.clone(), QuestionAnswer { options, note }))
            })
            .collect()
    }
}
