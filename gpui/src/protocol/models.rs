use super::loose::LooseRuntime;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SessionKind {
    Persona,
    Loose,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SessionState {
    Queued,
    Starting,
    Idle,
    Running,
    WaitingPermission,
    Stopped,
    Error,
}

impl SessionState {
    pub fn is_busy(self) -> bool {
        matches!(
            self,
            Self::Running | Self::WaitingPermission | Self::Starting
        )
    }

    pub fn is_live(self) -> bool {
        !matches!(self, Self::Stopped | Self::Error)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EffortLevel {
    None,
    Minimal,
    Low,
    Medium,
    High,
    #[serde(rename = "xhigh")]
    XHigh,
    Max,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PermissionMode {
    #[default]
    Default,
    AcceptEdits,
    Plan,
    DontAsk,
    Auto,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionSettings {
    pub model: String,
    pub effort: Option<EffortLevel>,
    pub permission_mode: PermissionMode,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct SessionSummary {
    pub id: String,
    pub persona_id: String,
    #[serde(default)]
    pub kind: Option<SessionKind>,
    #[serde(default)]
    pub runtime: Option<String>,
    /// Machine of the session; `None` = the hub's own.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub node_id: Option<String>,
    pub project_dir: String,
    /// Main folder of the session's project: `None` = absent (old hub, use `project_dir`),
    /// `Some(None)` = `null` (a chat without a folder).
    #[serde(default, deserialize_with = "present", skip_serializing_if = "Option::is_none")]
    pub environment: Option<Option<String>>,
    pub title: String,
    pub state: SessionState,
    #[serde(default)]
    pub parent_session_id: Option<String>,
    /// Who opened it; `None` = absent (old hub), see [`SessionSummary::started_by`].
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub started_by: Option<StartedBy>,
    #[serde(default)]
    pub preview: Option<String>,
    #[serde(default)]
    pub model: String,
    #[serde(default)]
    pub effort: Option<EffortLevel>,
    #[serde(default)]
    pub permission_mode: PermissionMode,
    pub created_at: i64,
    pub updated_at: i64,
}

/// Tells a present `null` (`Some(None)`) apart from a missing field (`None`, via `#[serde(default)]`).
fn present<'de, D: serde::Deserializer<'de>, T: Deserialize<'de>>(d: D) -> Result<Option<T>, D::Error> {
    T::deserialize(d).map(Some)
}

/// Who opened a session (docs/features/chats-de-agentes.md): you, another agent or the hub.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum StartedBy {
    You,
    Agent,
    Review,
    Arena,
    Debate,
    Routine,
}

impl SessionSummary {
    /// `startedBy`, or for an old hub: `agent` when it has a parent session, otherwise `you`.
    pub fn started_by(&self) -> StartedBy {
        self.started_by.unwrap_or(if self.parent_session_id.is_some() { StartedBy::Agent } else { StartedBy::You })
    }

    /// True for loose sessions without a persona (whether tagged by `kind` or `loose-*` persona id).
    pub fn is_loose(&self) -> bool {
        self.kind == Some(SessionKind::Loose) || LooseRuntime::from_persona_id(&self.persona_id).is_some()
    }

    /// Runtime of a loose session (from `runtime` or inferred from `loose-<runtime>`).
    pub fn loose_runtime(&self) -> Option<LooseRuntime> {
        if !self.is_loose() {
            return None;
        }
        self.runtime
            .as_deref()
            .and_then(LooseRuntime::from_runtime_str)
            .or_else(|| LooseRuntime::from_persona_id(&self.persona_id))
    }

    /// Runtime string carried by the session, falling back to `loose-<runtime>` when applicable.
    pub fn effective_runtime(&self) -> Option<&str> {
        self.runtime
            .as_deref()
            .filter(|r| !r.is_empty())
            .or_else(|| self.loose_runtime().map(LooseRuntime::as_str))
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct PermissionRequest {
    pub request_id: String,
    pub session_id: String,
    pub persona_id: String,
    pub tool_name: String,
    #[serde(default)]
    pub display_name: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    pub input_summary: String,
    #[serde(default)]
    pub blocked_path: Option<String>,
    #[serde(default)]
    pub decision_reason: Option<String>,
    #[serde(default)]
    pub default_to_no: bool,
    pub can_remember: bool,
    /// Blast radius: what allowing it would lose (docs/features/blast-radius.md).
    #[serde(default)]
    pub impact: Option<String>,
    pub created_at: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct QuotaWindow {
    pub utilization: f64,
    #[serde(default)]
    pub resets_at: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct Quota {
    pub status: String,
    #[serde(default)]
    pub five_hour: Option<QuotaWindow>,
    #[serde(default)]
    pub seven_day: Option<QuotaWindow>,
    pub updated_at: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct Usage {
    pub input_tokens: u64,
    pub output_tokens: u64,
    pub cache_read_tokens: u64,
    pub cache_creation_tokens: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SendMode {
    Steer,
    Queue,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PermissionDecision {
    Allow,
    Deny,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PermissionResolution {
    Allow,
    Deny,
    Expired,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum NoticeLevel {
    Info,
    Warning,
    Error,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct FolderEntry {
    pub name: String,
    pub path: String,
    pub is_git: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct FolderListing {
    pub path: String,
    #[serde(default)]
    pub parent: Option<String>,
    pub home: String,
    pub entries: Vec<FolderEntry>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct GithubRepo {
    pub name_with_owner: String,
    #[serde(default)]
    pub description: String,
    pub is_private: bool,
    pub updated_at: String,
}

impl GithubRepo {
    pub fn name(&self) -> &str {
        self.name_with_owner
            .split_once('/')
            .map(|(_, n)| n)
            .unwrap_or(&self.name_with_owner)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct ClonedRepo {
    pub path: String,
}
