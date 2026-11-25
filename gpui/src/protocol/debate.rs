use serde::{Deserialize, Serialize};
use std::collections::HashMap;

pub const DEBATE_MAX_TURNS: u32 = 100;
pub const DEBATE_HUMAN_ID: &str = "__human__";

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
    pub persona_ids: Vec<String>,
    pub max_turns: u32,
    pub session_ids: HashMap<String, String>,
    pub turns: Vec<DebateTurn>,
    pub round: u32,
    #[serde(default)]
    pub speaking: Option<String>,
    pub status: DebateStatus,
    #[serde(default)]
    pub ended_by: Option<DebateEnd>,
    pub created_at: i64,
    pub updated_at: i64,
}
