use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EvalOutcome {
    Success,
    Error,
    Interrupted,
    Timeout,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct SoulVariant {
    pub label: String,
    pub soul: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct VariantScore {
    pub label: String,
    pub score: f64,
    pub reason: String,
    pub output: String,
    pub outcome: EvalOutcome,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct EvalResult {
    pub id: String,
    pub created_at: i64,
    #[serde(default)]
    pub base_persona_id: Option<String>,
    #[serde(default)]
    pub judge_persona_id: Option<String>,
    pub task: String,
    pub rubric: String,
    pub scores: Vec<VariantScore>,
    pub winner: String,
    #[serde(default)]
    pub blind_mapping: HashMap<String, String>,
    #[serde(default)]
    pub judge_raw: String,
}
