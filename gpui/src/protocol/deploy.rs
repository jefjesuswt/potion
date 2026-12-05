//! Self-update from the app (`hub/src/protocol/deploy.ts`, docs/features/actualizar.md).
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct DeployNode {
    pub name: String,
    pub result: String,
    #[serde(default)]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DeployState {
    Running,
    Done,
    Failed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct DeployRun {
    pub state: DeployState,
    #[serde(default)]
    pub step: Option<String>,
    #[serde(default)]
    pub commit: Option<String>,
    #[serde(default)]
    pub from: Option<String>,
    pub started_at: i64,
    #[serde(default)]
    pub ended_at: Option<i64>,
    #[serde(default)]
    pub error: Option<String>,
    #[serde(default)]
    pub nodes: Option<Vec<DeployNode>>,
}

/// `deploy.status` / `deploy.check`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct DeployInfo {
    pub commit: String,
    pub version: String,
    pub available: bool,
    pub behind: Option<u32>,
    pub latest: Option<String>,
    pub status: Option<DeployRun>,
}

impl DeployInfo {
    pub fn running(&self) -> bool {
        self.status.as_ref().is_some_and(|s| s.state == DeployState::Running)
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct DeployStartPayload {
    pub desktop: bool,
}
