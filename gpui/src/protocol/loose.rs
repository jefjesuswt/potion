//! Wire types for loose sessions without a persona (`hub/src/protocol/loose.ts`, ADR 0046).
use serde::{Deserialize, Serialize};

/// Runtimes that support loose sessions without a persona.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LooseRuntime {
    Claude,
    Opencode,
    Agy,
}

impl LooseRuntime {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Claude => "claude",
            Self::Opencode => "opencode",
            Self::Agy => "agy",
        }
    }

    pub fn from_runtime_str(s: &str) -> Option<Self> {
        match s {
            "claude" => Some(Self::Claude),
            "opencode" => Some(Self::Opencode),
            "agy" => Some(Self::Agy),
            _ => None,
        }
    }

    pub fn display_name(self) -> &'static str {
        match self {
            Self::Claude => "Claude Code",
            Self::Opencode => "opencode",
            Self::Agy => "Antigravity",
        }
    }

    /// Implicit persona id used by the hub for `session.start` (`loose-<runtime>`).
    pub fn persona_id(self) -> &'static str {
        match self {
            Self::Claude => "loose-claude",
            Self::Opencode => "loose-opencode",
            Self::Agy => "loose-agy",
        }
    }

    pub fn from_persona_id(id: &str) -> Option<Self> {
        id.strip_prefix("loose-").and_then(Self::from_runtime_str)
    }
}

/// An existing conversation discovered read-only from a local runtime store.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct LooseSession {
    pub runtime: LooseRuntime,
    pub id: String,
    pub title: String,
    pub project_dir: String,
    #[serde(default)]
    pub git_branch: Option<String>,
    pub updated_at: i64,
    #[serde(default)]
    pub created_at: Option<i64>,
    pub can_fork: bool,
    #[serde(default)]
    pub in_use: Option<bool>,
    /// Machine of the session; `None` = the hub's own.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub node_id: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LooseMessageRole {
    User,
    Assistant,
    System,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct LooseHistoryMessage {
    pub role: LooseMessageRole,
    pub text: String,
    #[serde(default)]
    pub at: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct LooseHistory {
    pub messages: Vec<LooseHistoryMessage>,
    #[serde(default)]
    pub partial: Option<bool>,
}

/// An installed runtime with loose-session support and the paths searched (for empty state).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct LooseRuntimeInfo {
    pub runtime: LooseRuntime,
    pub name: String,
    pub can_fork: bool,
    pub searched: Vec<String>,
    /// Machine of the session; `None` = the hub's own.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub node_id: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LooseContinueMode {
    Fork,
    Here,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LooseListPayload {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub runtime: Option<LooseRuntime>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub limit: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LooseHistoryPayload {
    pub runtime: LooseRuntime,
    pub id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub limit: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub offset: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub node_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LooseContinuePayload {
    pub runtime: LooseRuntime,
    pub id: String,
    pub mode: LooseContinueMode,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub node_id: Option<String>,
}
