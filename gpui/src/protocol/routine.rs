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
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RoutineRunStatus {
    Running,
    Success,
    Error,
    Interrupted,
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
}
