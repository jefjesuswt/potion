use super::models::Usage;
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum UserMessageMode {
    Steer,
    Queue,
    Interrupt,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TurnOutcome {
    Success,
    Error,
    Interrupted,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum SessionEvent {
    UserMessage {
        text: String,
        mode: UserMessageMode,
    },
    #[serde(rename_all = "camelCase")]
    TextDelta {
        message_id: String,
        delta: String,
    },
    #[serde(rename_all = "camelCase")]
    Text {
        message_id: String,
        text: String,
    },
    #[serde(rename_all = "camelCase")]
    ToolUse {
        tool_use_id: String,
        name: String,
        summary: String,
        #[serde(default)]
        input: Option<Value>,
    },
    #[serde(rename_all = "camelCase")]
    ToolResult {
        tool_use_id: String,
        is_error: bool,
        summary: String,
        #[serde(default)]
        output: Option<String>,
    },
    #[serde(rename_all = "camelCase")]
    TurnEnd {
        outcome: TurnOutcome,
        num_turns: u32,
        cost_usd: f64,
        usage: Usage,
    },
    RuntimeError {
        message: String,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
pub struct SessionEventEnvelope {
    #[serde(default)]
    pub seq: Option<i64>,
    pub session_id: String,
    pub ts: i64,
    pub event: SessionEvent,
}
