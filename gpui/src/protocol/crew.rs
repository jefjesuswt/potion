//! Plan and subagents of a session (`hub/src/protocol/crew.ts`, docs/features/plan-y-subagentes.md).
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CrewPhase {
    Plan,
    Design,
    Delegate,
    Review,
    Close,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct CrewTask {
    pub title: String,
    #[serde(default)]
    pub after: Vec<u32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct CrewPlan {
    pub title: String,
    pub phase: CrewPhase,
    pub total: u32,
    pub done: u32,
    pub finished: bool,
    pub tasks: Vec<CrewTask>,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CrewAgentStatus {
    Running,
    Done,
    Failed,
    Stopped,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct CrewAgent {
    pub id: String,
    #[serde(default)]
    pub tool_use_id: Option<String>,
    #[serde(rename = "type")]
    pub kind: String,
    pub description: String,
    pub status: CrewAgentStatus,
    #[serde(default)]
    pub model: Option<String>,
    pub depth: u32,
    pub context_tokens: u64,
    pub tokens: u64,
    pub tool_uses: u32,
    pub duration_ms: u64,
    #[serde(default)]
    pub last_tool: Option<String>,
    #[serde(default)]
    pub summary: Option<String>,
    #[serde(default)]
    pub step_done: Option<u32>,
    #[serde(default)]
    pub step_total: Option<u32>,
    #[serde(default)]
    pub step_note: Option<String>,
    pub started_at: i64,
    #[serde(default)]
    pub ended_at: Option<i64>,
}

/// `session.crew`: the request's answer and the event (the whole list each time).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct SessionCrew {
    pub session_id: String,
    pub plan: Option<CrewPlan>,
    pub agents: Vec<CrewAgent>,
}

impl SessionCrew {
    /// Whether the band above the composer shows: a plan, or at least one subagent.
    pub fn is_visible(&self) -> bool {
        self.plan.is_some() || !self.agents.is_empty()
    }
}
