use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MemoryProposalStatus {
    Pending,
    Approved,
    Rejected,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MemoryProposalDecision {
    Approve,
    Reject,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct MemoryProposal {
    pub id: String,
    pub persona_id: String,
    pub session_id: String,
    pub line: String,
    pub reason: String,
    #[serde(default)]
    pub replaces: Vec<String>,
    pub status: MemoryProposalStatus,
    pub created_at: i64,
    #[serde(default)]
    pub resolved_at: Option<i64>,
}
