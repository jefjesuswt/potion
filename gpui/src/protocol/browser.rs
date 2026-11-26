//! Shared browser and artifacts (`hub/src/protocol/browser.ts`, docs/decisions/0042).
use serde::{Deserialize, Serialize};

/// `projectDir` reserved by the hub for the artifact viewer's own browser (`hub/src/protocol/browser.ts`).
pub const ARTIFACT_VIEWER: &str = "potion:artifact-viewer";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct BrowserTab {
    pub target_id: String,
    pub url: String,
    pub title: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct BrowserState {
    pub project_dir: String,
    pub running: bool,
    pub tabs: Vec<BrowserTab>,
    #[serde(default)]
    pub active_target_id: Option<String>,
    #[serde(default)]
    pub error: Option<String>,
}

impl BrowserState {
    pub fn active_tab(&self) -> Option<&BrowserTab> {
        let id = self.active_target_id.as_deref()?;
        self.tabs.iter().find(|t| t.target_id == id)
    }
}

/// One JPEG frame (base64) of the active tab; `width`/`height` in CSS px of the page.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct BrowserFrame {
    pub project_dir: String,
    pub target_id: String,
    pub data: String,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct ArtifactVersion {
    pub version: u32,
    pub created_at: i64,
    #[serde(default)]
    pub session_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct Artifact {
    pub project_dir: String,
    pub name: String,
    pub title: String,
    pub entry: String,
    pub latest: u32,
    pub versions: Vec<ArtifactVersion>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserOpenPayload {
    pub project_dir: String,
    pub start: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserProjectPayload {
    pub project_dir: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserWatchPayload {
    pub project_dir: String,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserNavigatePayload {
    pub project_dir: String,
    pub url: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum HistoryAction {
    Back,
    Forward,
    Reload,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserHistoryPayload {
    pub project_dir: String,
    pub action: HistoryAction,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserSelectTabPayload {
    pub project_dir: String,
    pub target_id: String,
}

/// `type`: mousePressed | mouseReleased | mouseMoved | mouseWheel. Coordinates in page CSS px.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserMousePayload {
    pub project_dir: String,
    #[serde(rename = "type")]
    pub kind: &'static str,
    pub x: f64,
    pub y: f64,
    pub button: &'static str,
    pub click_count: u8,
    pub delta_x: f64,
    pub delta_y: f64,
    pub modifiers: u8,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserKeyPayload {
    pub project_dir: String,
    pub key: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    pub modifiers: u8,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtifactOpenPayload {
    pub project_dir: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtifactRefPayload {
    pub project_dir: String,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtifactThumbnail {
    pub version: u32,
    /// PNG, base64.
    pub data: String,
}
