use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum RoutineSchedule {
    Daily {
        hour: u8,
        minute: u8,
    },
    #[serde(rename_all = "camelCase")]
    Weekly {
        day_of_week: u8,
        hour: u8,
        minute: u8,
    },
    #[serde(rename_all = "camelCase")]
    Interval {
        every_minutes: u32,
    },
    /// Cron de 5 campos: `0 9 * * 1-5`.
    Cron {
        expr: String,
    },
    /// Una sola vez, en ese instante (epoch ms).
    Once {
        at: i64,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RoutineRunStatus {
    Running,
    Success,
    Error,
    Interrupted,
    /// Le tocaba con el hub apagado y la rutina dice «skip».
    Missed,
}

/// Qué puede hacer una corrida sin nadie delante. Leer, siempre.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoutineAccess {
    #[serde(default)]
    pub edits: bool,
    #[serde(default)]
    pub web: bool,
    #[serde(default)]
    pub commands: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RoutineMissedRuns {
    #[default]
    RunOnce,
    Skip,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RoutineNotify {
    Always,
    #[default]
    OnFailure,
    Never,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RoutineTrigger {
    Schedule,
    Manual,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct RoutineRun {
    pub id: String,
    pub routine_id: String,
    #[serde(default)]
    pub session_id: Option<String>,
    pub trigger: RoutineTrigger,
    pub status: RoutineRunStatus,
    pub started_at: i64,
    #[serde(default)]
    pub ended_at: Option<i64>,
    #[serde(default)]
    pub summary: Option<String>,
    #[serde(default)]
    pub error: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct Routine {
    pub id: String,
    pub name: String,
    pub persona_id: String,
    #[serde(default)]
    pub project_dir: Option<String>,
    pub prompt: String,
    pub schedule: RoutineSchedule,
    pub enabled: bool,
    #[serde(default)]
    pub last_run_at: Option<i64>,
    #[serde(default)]
    pub next_run_at: Option<i64>,
    #[serde(default)]
    pub last_status: Option<RoutineRunStatus>,
    #[serde(default)]
    pub timezone: Option<String>,
    #[serde(default)]
    pub access: RoutineAccess,
    #[serde(default)]
    pub missed_runs: RoutineMissedRuns,
    #[serde(default)]
    pub notify: RoutineNotify,
    /// Estados de las últimas corridas, la más reciente primero.
    #[serde(default)]
    pub recent: Vec<RoutineRunStatus>,
    #[serde(default)]
    pub failure_streak: u32,
    #[serde(default)]
    pub last_summary: Option<String>,
    #[serde(default)]
    pub last_duration_ms: Option<i64>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct RoutineDraft {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    pub name: String,
    pub persona_id: String,
    #[serde(default)]
    pub project_dir: Option<String>,
    pub prompt: String,
    pub schedule: RoutineSchedule,
    pub enabled: bool,
    #[serde(default)]
    pub timezone: Option<String>,
    #[serde(default)]
    pub access: RoutineAccess,
    #[serde(default)]
    pub missed_runs: RoutineMissedRuns,
    #[serde(default)]
    pub notify: RoutineNotify,
}
