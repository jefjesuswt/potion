pub mod board;
pub mod browser;
pub mod board_requests;
pub mod debate;
pub mod eval;
pub mod loose;
pub mod memory;
pub mod models;
pub mod persona;
pub mod plan;
pub mod questions;
pub mod requests;
pub mod routine;
pub mod search;
pub mod session;
pub mod terminal;
pub mod workspace;

#[cfg(test)]
mod fixtures_test;
#[cfg(test)]
mod persona_save_test;

use board::Card;
use debate::Debate;
use memory::MemoryProposal;
use plan::PlanReview;
use questions::QuestionSet;
use models::{NoticeLevel, PermissionRequest, PermissionResolution, Quota, SessionSettings, SessionState};
use routine::Routine;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use session::SessionEventEnvelope;
use terminal::BackgroundTask;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawHubEnvelope {
    #[serde(rename = "type")]
    msg_type: String,
    #[serde(default)]
    #[allow(dead_code)]
    ts: i64,
    #[serde(default)]
    payload: Value,
}

#[derive(Debug, Clone, Serialize)]
struct RawClientEnvelope<'a, P: Serialize> {
    #[serde(rename = "type")]
    msg_type: &'a str,
    id: &'a str,
    payload: &'a P,
}

/// Messages sent from hub to client (`hub/src/protocol/hub-messages.ts`).
#[derive(Debug, Clone, PartialEq)]
pub enum HubMessage {
    Welcome {
        hub_version: String,
        potion_version: Option<String>,
        last_seq: i64,
        quota: Option<Quota>,
    },
    Ack {
        reply_to: String,
        result: Value,
    },
    Error {
        reply_to: Option<String>,
        code: String,
        message: String,
    },
    Event(SessionEventEnvelope),
    Status {
        session_id: String,
        state: SessionState,
        title: Option<String>,
        settings: Option<SessionSettings>,
    },
    PermissionRequested(PermissionRequest),
    PermissionResolved {
        request_id: String,
        decision: PermissionResolution,
    },
    QuotaChanged(Quota),
    Notice {
        level: NoticeLevel,
        message: String,
    },
    BoardChanged(Card),
    DebateChanged(Debate),
    TerminalOutput {
        terminal_id: String,
        data: String,
    },
    TerminalExit {
        terminal_id: String,
        exit_code: Option<i32>,
    },
    TaskChanged(BackgroundTask),
    RoutineChanged(Routine),
    /// Se creó o cambió una persona: la lista entera, como `personas.list`.
    PersonasChanged(Vec<persona::PersonaSummary>),
    RoutineDeleted {
        routine_id: String,
    },
    MemoryProposalChanged(MemoryProposal),
    PlanChanged(PlanReview),
    QuestionsChanged(QuestionSet),
    BrowserChanged(browser::BrowserState),
    BrowserFrame(browser::BrowserFrame),
    ArtifactChanged(browser::Artifact),
    Unknown(String),
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
struct WelcomePayload {
    hub_version: String,
    #[serde(default)]
    potion_version: Option<String>,
    last_seq: i64,
    #[serde(default)]
    quota: Option<Quota>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
struct AckPayload {
    reply_to: String,
    #[serde(default)]
    result: Value,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
struct ErrorPayload {
    #[serde(default)]
    reply_to: Option<String>,
    code: String,
    message: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
struct StatusPayload {
    session_id: String,
    state: SessionState,
    #[serde(default)]
    title: Option<String>,
    #[serde(default)] settings: Option<SessionSettings>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
struct PermissionResolvedPayload {
    request_id: String,
    decision: PermissionResolution,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
struct NoticePayload {
    level: NoticeLevel,
    message: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
struct TerminalOutputPayload {
    terminal_id: String,
    data: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
struct TerminalExitPayload {
    terminal_id: String,
    #[serde(default)]
    exit_code: Option<i32>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, serde(deny_unknown_fields))]
struct RoutineDeletedPayload {
    routine_id: String,
}

pub fn decode_hub_message(text: &str) -> Result<HubMessage, serde_json::Error> {
    let raw: RawHubEnvelope = serde_json::from_str(text)?;
    let p = raw.payload;
    match raw.msg_type.as_str() {
        "welcome" => {
            let v: WelcomePayload = serde_json::from_value(p)?;
            Ok(HubMessage::Welcome {
                hub_version: v.hub_version,
                potion_version: v.potion_version,
                last_seq: v.last_seq,
                quota: v.quota,
            })
        }
        "ack" => {
            let v: AckPayload = serde_json::from_value(p)?;
            Ok(HubMessage::Ack {
                reply_to: v.reply_to,
                result: v.result,
            })
        }
        "error" => {
            let v: ErrorPayload = serde_json::from_value(p)?;
            Ok(HubMessage::Error {
                reply_to: v.reply_to,
                code: v.code,
                message: v.message,
            })
        }
        "session.event" => Ok(HubMessage::Event(serde_json::from_value(p)?)),
        "session.status" => {
            let v: StatusPayload = serde_json::from_value(p)?;
            Ok(HubMessage::Status {
                session_id: v.session_id,
                state: v.state,
                title: v.title,
                settings: v.settings,
            })
        }
        "permission.requested" => Ok(HubMessage::PermissionRequested(serde_json::from_value(p)?)),
        "permission.resolved" => {
            let v: PermissionResolvedPayload = serde_json::from_value(p)?;
            Ok(HubMessage::PermissionResolved {
                request_id: v.request_id,
                decision: v.decision,
            })
        }
        "quota" => Ok(HubMessage::QuotaChanged(serde_json::from_value(p)?)),
        "notice" => {
            let v: NoticePayload = serde_json::from_value(p)?;
            Ok(HubMessage::Notice {
                level: v.level,
                message: v.message,
            })
        }
        "board.changed" => Ok(HubMessage::BoardChanged(serde_json::from_value(p)?)),
        "debate.changed" => Ok(HubMessage::DebateChanged(serde_json::from_value(p)?)),
        "terminal.output" => {
            let v: TerminalOutputPayload = serde_json::from_value(p)?;
            Ok(HubMessage::TerminalOutput {
                terminal_id: v.terminal_id,
                data: v.data,
            })
        }
        "terminal.exit" => {
            let v: TerminalExitPayload = serde_json::from_value(p)?;
            Ok(HubMessage::TerminalExit {
                terminal_id: v.terminal_id,
                exit_code: v.exit_code,
            })
        }
        "task.changed" => Ok(HubMessage::TaskChanged(serde_json::from_value(p)?)),
        "routine.changed" => Ok(HubMessage::RoutineChanged(serde_json::from_value(p)?)),
        "personas.changed" => Ok(HubMessage::PersonasChanged(serde_json::from_value(p)?)),
        "routine.deleted" => {
            let v: RoutineDeletedPayload = serde_json::from_value(p)?;
            Ok(HubMessage::RoutineDeleted {
                routine_id: v.routine_id,
            })
        }
        "memory.proposal.changed" => Ok(HubMessage::MemoryProposalChanged(serde_json::from_value(
            p,
        )?)),
        "plan.changed" => Ok(HubMessage::PlanChanged(serde_json::from_value(p)?)),
        "questions.changed" => Ok(HubMessage::QuestionsChanged(serde_json::from_value(p)?)),
        "browser.changed" => Ok(HubMessage::BrowserChanged(serde_json::from_value(p)?)),
        "browser.frame" => Ok(HubMessage::BrowserFrame(serde_json::from_value(p)?)),
        "artifact.changed" => Ok(HubMessage::ArtifactChanged(serde_json::from_value(p)?)),
        other => Ok(HubMessage::Unknown(other.to_string())),
    }
}

pub fn encode_client_request<P: Serialize>(
    msg_type: &str,
    id: &str,
    payload: &P,
) -> Result<String, serde_json::Error> {
    serde_json::to_string(&RawClientEnvelope {
        msg_type,
        id,
        payload,
    })
}
