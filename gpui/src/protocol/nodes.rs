//! Machines paired as nodes of the main hub (`hub/src/protocol/nodes.ts`, ADR 0046).
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct NodeSummary {
    pub id: String,
    pub name: String,
    pub online: bool,
    #[serde(default)]
    pub last_seen_at: Option<i64>,
    #[serde(default)]
    pub version: Option<String>,
    #[serde(default)]
    pub runtimes: Vec<String>,
}

/// Temporary PIN to pair a machine: `potion-hub node pair <ws://…/ws> <PIN>` on it.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct NodePairInfo {
    pub pin: String,
    pub expires_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NodeRemovePayload {
    pub node_id: String,
}
