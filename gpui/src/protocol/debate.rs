use serde::{Deserialize, Serialize};
use std::collections::HashMap;

pub const DEBATE_MAX_TURNS: u32 = 100;
pub const DEBATE_HUMAN_ID: &str = "__human__";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum DebateGoalKind {
    Choose,
    Decision,
    Cards,
    Risks,
}

impl DebateGoalKind {
    pub const ALL: [Self; 4] = [Self::Choose, Self::Decision, Self::Cards, Self::Risks];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Choose => "choose",
            Self::Decision => "decision",
            Self::Cards => "cards",
            Self::Risks => "risks",
        }
    }

    pub fn needs_project_dir(self) -> bool {
        matches!(self, Self::Decision | Self::Cards)
    }
}

/// Goal sent when starting a debate (`debate.start`). Never includes `free`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum DebateGoal {
    Choose { question: String, options: Vec<String> },
    Decision { question: String },
    Cards { question: String },
    Risks { question: String },
}

/// Goal stored on a `Debate`: includes `free` only for legacy debates created before 0047.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum StoredDebateGoal {
    Choose { question: String, options: Vec<String> },
    Decision { question: String },
    Cards { question: String },
    Risks { question: String },
    #[default]
    Free,
}

impl StoredDebateGoal {
    pub fn question(&self) -> Option<&str> {
        match self {
            Self::Choose { question, .. }
            | Self::Decision { question }
            | Self::Cards { question }
            | Self::Risks { question } => Some(question.as_str()),
            Self::Free => None,
        }
    }

    pub fn options(&self) -> &[String] {
        match self {
            Self::Choose { options, .. } => options,
            _ => &[],
        }
    }

    pub fn is_free(&self) -> bool {
        matches!(self, Self::Free)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct RejectedOption {
    pub option: String,
    pub why: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct ChooseDraft {
    pub winner: usize,
    pub reasons: Vec<String>,
    pub rejected: Vec<RejectedOption>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct DecisionDraft {
    pub title: String,
    pub context: String,
    pub decision: String,
    pub consequences: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct DraftCard {
    pub title: String,
    pub body: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct CardsDraft {
    pub cards: Vec<DraftCard>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RiskSeverity {
    Low,
    Medium,
    High,
}

impl RiskSeverity {
    pub const ALL: [Self; 3] = [Self::Low, Self::Medium, Self::High];
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct RiskItem {
    pub risk: String,
    pub severity: RiskSeverity,
    pub mitigation: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct RisksDraft {
    pub items: Vec<RiskItem>,
    pub open_questions: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum DebateOutcomeDraft {
    Choose(ChooseDraft),
    Decision(DecisionDraft),
    Cards(CardsDraft),
    Risks(RisksDraft),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum DebateOutcomeApplied {
    Path {
        path: String,
    },
    CardIds {
        #[serde(rename = "cardIds")]
        card_ids: Vec<String>,
    },
    Saved {
        saved: bool,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DebateOutcomeStatus {
    Drafting,
    Proposed,
    Approved,
    Discarded,
    Failed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DebateOutcomeDecision {
    Approve,
    Discard,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct DebateOutcome {
    pub status: DebateOutcomeStatus,
    #[serde(default)]
    pub draft: Option<DebateOutcomeDraft>,
    #[serde(default)]
    pub raw: Option<String>,
    #[serde(default)]
    pub error: Option<String>,
    #[serde(default)]
    pub applied: Option<DebateOutcomeApplied>,
    pub moderator_id: String,
    pub updated_at: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct DebateTurn {
    pub persona_id: String,
    pub round: u32,
    pub text: String,
    pub passed: bool,
    pub at: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DebateEnd {
    OthersPassed,
    AllPassed,
    Coordinator,
    MaxTurns,
    User,
    Error,
    Interrupted,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DebateStatus {
    Running,
    Closed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct Debate {
    pub id: String,
    pub topic: String,
    #[serde(default)]
    pub goal: StoredDebateGoal,
    pub persona_ids: Vec<String>,
    #[serde(default)]
    pub moderator_id: Option<String>,
    pub max_turns: u32,
    pub session_ids: HashMap<String, String>,
    pub turns: Vec<DebateTurn>,
    pub round: u32,
    #[serde(default)]
    pub speaking: Option<String>,
    pub status: DebateStatus,
    #[serde(default)]
    pub ended_by: Option<DebateEnd>,
    #[serde(default)]
    pub outcome: Option<DebateOutcome>,
    pub created_at: i64,
    pub updated_at: i64,
}
