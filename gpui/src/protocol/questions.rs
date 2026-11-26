//! Agent questions (`hub/src/protocol/questions.ts`, docs/features/clarify.md).
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Reserved id of the "Other" option: the answer is the note.
pub const OTHER_OPTION_ID: &str = "other";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum QuestionSetStatus {
    Pending,
    Answered,
    Expired,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum QuestionSource {
    Ask,
    Clarify,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct QuestionOption {
    pub id: String,
    pub text: String,
    #[serde(default)]
    pub detail: Option<String>,
    #[serde(default)]
    pub recommended: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct Question {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub group: Option<String>,
    #[serde(default)]
    pub header: Option<String>,
    #[serde(default)]
    pub context: Option<String>,
    #[serde(default)]
    pub key: Option<bool>,
    #[serde(default)]
    pub multiple: Option<bool>,
    pub options: Vec<QuestionOption>,
    #[serde(default)]
    pub decided: Option<String>,
}

impl Question {
    pub fn is_multiple(&self) -> bool {
        self.multiple.unwrap_or(false)
    }
    pub fn is_key(&self) -> bool {
        self.key.unwrap_or(false)
    }
    pub fn is_open(&self) -> bool {
        self.options.is_empty()
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct QuestionAnswer {
    pub options: Vec<String>,
    #[serde(default)]
    pub note: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct QuestionSet {
    pub id: String,
    pub session_id: String,
    pub persona_id: String,
    pub source: QuestionSource,
    #[serde(default)]
    pub tool_use_id: Option<String>,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub subtitle: Option<String>,
    pub questions: Vec<Question>,
    pub status: QuestionSetStatus,
    #[serde(default)]
    pub answers: Option<BTreeMap<String, QuestionAnswer>>,
    pub created_at: i64,
    #[serde(default)]
    pub resolved_at: Option<i64>,
}

impl QuestionSet {
    /// Questions the user answers (decided ones are only shown).
    pub fn open_questions(&self) -> impl Iterator<Item = &Question> {
        self.questions.iter().filter(|q| q.decided.is_none())
    }
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestionsListPayload {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub session_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub status: Option<QuestionSetStatus>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestionsAnswerPayload {
    pub set_id: String,
    pub answers: BTreeMap<String, QuestionAnswer>,
}
