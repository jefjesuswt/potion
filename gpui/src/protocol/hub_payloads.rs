//! Shapes of the hub → client payloads that `decode_hub_message` unpacks into `HubMessage` variants.
use super::models::{NoticeLevel, PermissionResolution, Quota, SessionSettings, SessionState};
use serde::Deserialize;
use serde_json::Value;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub(super) struct WelcomePayload {
    pub(super) hub_version: String,
    #[serde(default)]
    pub(super) potion_version: Option<String>,
    pub(super) last_seq: i64,
    #[serde(default)]
    pub(super) quota: Option<Quota>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub(super) struct AckPayload {
    pub(super) reply_to: String,
    #[serde(default)]
    pub(super) result: Value,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub(super) struct ErrorPayload {
    #[serde(default)]
    pub(super) reply_to: Option<String>,
    pub(super) code: String,
    pub(super) message: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub(super) struct StatusPayload {
    pub(super) session_id: String,
    pub(super) state: SessionState,
    #[serde(default)]
    pub(super) title: Option<String>,
    #[serde(default)]
    pub(super) settings: Option<SessionSettings>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub(super) struct PermissionResolvedPayload {
    pub(super) request_id: String,
    pub(super) decision: PermissionResolution,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub(super) struct NoticePayload {
    pub(super) level: NoticeLevel,
    pub(super) message: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub(super) struct TerminalOutputPayload {
    pub(super) terminal_id: String,
    pub(super) data: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub(super) struct TerminalExitPayload {
    pub(super) terminal_id: String,
    #[serde(default)]
    pub(super) exit_code: Option<i32>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub(super) struct RoutineDeletedPayload {
    pub(super) routine_id: String,
}
