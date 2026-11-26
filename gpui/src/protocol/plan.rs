//! Plan review (`hub/src/protocol/plan.ts`, docs/decisions/0038).
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PlanStatus {
    Pending,
    ChangesRequested,
    Approved,
    Expired,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PlanAuthor {
    Agent,
    User,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct PlanVersionMeta {
    pub version: u32,
    pub author: PlanAuthor,
    pub created_at: i64,
    #[serde(default)]
    pub path: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct PlanVersion {
    pub plan_id: String,
    pub version: u32,
    pub author: PlanAuthor,
    pub created_at: i64,
    #[serde(default)]
    pub path: Option<String>,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct PlanComment {
    pub id: String,
    pub version: u32,
    pub block: usize,
    pub quote: String,
    pub text: String,
    pub created_at: i64,
    pub sent: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct PlanReview {
    pub id: String,
    pub session_id: String,
    pub persona_id: String,
    pub project_dir: String,
    pub title: String,
    pub status: PlanStatus,
    pub awaiting: bool,
    pub versions: Vec<PlanVersionMeta>,
    pub comments: Vec<PlanComment>,
    pub created_at: i64,
    pub updated_at: i64,
}

impl PlanReview {
    pub fn latest_version(&self) -> u32 {
        self.versions.last().map(|v| v.version).unwrap_or(1)
    }

    /// Comments not yet sent to the agent with "Request changes".
    pub fn unsent_comments(&self) -> usize {
        self.comments.iter().filter(|c| !c.sent).count()
    }
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlansListPayload {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub session_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanVersionPayload {
    pub plan_id: String,
    pub version: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanCommentPayload {
    pub plan_id: String,
    pub version: u32,
    pub block: usize,
    pub quote: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanCommentDeletePayload {
    pub plan_id: String,
    pub comment_id: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanEditPayload {
    pub plan_id: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanIdPayload {
    pub plan_id: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanRequestChangesPayload {
    pub plan_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}
