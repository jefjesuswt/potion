use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CardStatus {
    Backlog,
    Ready,
    InProgress,
    Review,
    Verified,
    Done,
    Blocked,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Actor {
    Human,
    #[serde(rename_all = "camelCase")]
    Session {
        session_id: String,
        persona_id: String,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EvidenceKind {
    Test,
    Screenshot,
    Video,
    Log,
    Trace,
    Other,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct Evidence {
    pub id: String,
    pub path: String,
    pub kind: EvidenceKind,
    pub added_by: Actor,
    pub added_at: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum VerdictValue {
    PASS,
    FAIL,
    BLOCKED,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct Verdict {
    pub id: String,
    pub verdict: VerdictValue,
    pub reason: String,
    pub evidence_ids: Vec<String>,
    pub by: Actor,
    pub created_at: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GateStatus {
    Pending,
    Running,
    Passed,
    Failed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct GateStep {
    pub name: String,
    pub status: GateStatus,
    #[serde(default)]
    pub duration_ms: Option<i64>,
    #[serde(default)]
    pub output: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GateStage {
    Turn,
    Review,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct GateRun {
    pub status: GateStatus,
    #[serde(default)]
    pub stage: Option<GateStage>,
    #[serde(default)]
    pub only: Option<String>,
    pub steps: Vec<GateStep>,
    #[serde(default)]
    pub fingerprint: Option<String>,
    /// Commit (HEAD) sobre el que corrieron los gates: el revisor lo compara con el PR.
    #[serde(default)]
    pub head: Option<String>,
    /// Había cambios sin confirmar al correr: el HEAD coincide con el PR pero se probó más código.
    #[serde(default)]
    pub dirty: Option<bool>,
    pub started_at: i64,
    #[serde(default)]
    pub finished_at: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct CardComment {
    pub id: String,
    pub text: String,
    pub by: Actor,
    pub created_at: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ArenaStatus {
    Running,
    Judging,
    Decided,
    Promoted,
    Discarded,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct ArenaAttempt {
    pub id: String,
    pub persona_id: String,
    pub session_id: String,
    pub dir: String,
    pub branch: String,
    pub status: String,
    #[serde(default)]
    pub gate_run: Option<GateRun>,
    #[serde(default)]
    pub added: Option<u32>,
    #[serde(default)]
    pub removed: Option<u32>,
    #[serde(default)]
    pub score: Option<f64>,
    #[serde(default)]
    pub reason: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct Arena {
    pub status: ArenaStatus,
    pub judge_persona_id: String,
    pub attempts: Vec<ArenaAttempt>,
    #[serde(default)]
    pub winner_id: Option<String>,
    #[serde(default)]
    pub error: Option<String>,
    #[serde(default)]
    pub promoted_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct Card {
    pub id: String,
    pub project_dir: String,
    /// Main folder of the card's project; missing (old hub) = `project_dir`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub environment: Option<String>,
    pub title: String,
    pub body: String,
    #[serde(default)]
    pub feature: Option<String>,
    pub status: CardStatus,
    #[serde(default)]
    pub owner_session_id: Option<String>,
    pub assignees: Vec<String>,
    #[serde(default)]
    pub blocked_reason: Option<String>,
    pub evidence: Vec<Evidence>,
    pub verdicts: Vec<Verdict>,
    pub comments: Vec<CardComment>,
    #[serde(default)]
    pub gate_run: Option<GateRun>,
    #[serde(default)]
    pub gate_failures: u32,
    #[serde(default)]
    pub gate_history: Vec<GateRun>,
    #[serde(default)]
    pub arena: Option<Arena>,
    /// When the card was archived (ms). Missing = on the board; only done cards archive.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub archived_at: Option<i64>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct EvidenceLink {
    pub path: String,
    pub expires_at: i64,
}
