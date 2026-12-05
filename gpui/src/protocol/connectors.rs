//! MCP servers of a session (`hub/src/protocol/connectors.ts`): the Agent tab's "Connectors".
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct McpConnector {
    pub name: String,
    /// The runtime's own word: "connected", "failed", "needs-auth", "pending"…
    pub status: String,
    #[serde(default)]
    pub source: Option<String>,
}

/// `session.connectors` event: the session (re)started and its runtime announced its MCP servers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct SessionConnectors {
    pub session_id: String,
    pub connectors: Vec<McpConnector>,
}
