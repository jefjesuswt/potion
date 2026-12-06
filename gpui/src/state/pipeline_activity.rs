//! Pure state decisions for board pipeline step activities, tooltips and card attention badges
//! (`docs/features/pipeline.md`, states 10–13 and "Actividad de un paso").
use super::board_helpers::can_direct_done;
use super::pipeline::StepState;
use super::questions_state::QuestionsState;
use crate::i18n::{fill, tr};
use crate::protocol::board::{Actor, Card, CardStatus, GateStatus};
use crate::protocol::models::{PermissionRequest, SessionState, SessionSummary};
use crate::protocol::persona::PersonaSummary;

/// Canonical step slugs matching `pipeline_step_<slug>` test tags.
pub const STEP_SLUGS: [&str; 4] = ["build", "gates", "review", "done"];
/// Step names shown in the strip and tooltips.
pub const STEP_NAMES: [&str; 4] = ["Build", "Gates", "Review", "Done"];

/// Motion activity of a pipeline step (`docs/features/pipeline.md`, "Actividad de un paso").
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StepActivity {
    /// Its session or gate run is actively working (rotating spinner arc, 1 turn/s).
    Running,
    /// Its turn, waiting on queue / reviewer / unblock (three pulsing dots, 1.5 s).
    Waiting,
    /// Card is in Ready and Build is next (soft pulsing ring, 1.6 s).
    Ready,
    /// Just transitioned to Done (one-shot 300 ms pop; never on initial board open).
    Passed,
    /// Just transitioned to Failed (one-shot 400 ms shake; never on initial board open).
    Failed,
    /// Future step or already settled (still).
    Idle,
}

/// Pure function deciding the activity of a pipeline step from the card, its sessions and optional previous state.
pub fn step_activity(
    card: &Card,
    step_index: usize,
    step_state: StepState,
    prev_state: Option<StepState>,
    sessions: &[SessionSummary],
    personas: &[PersonaSummary],
) -> StepActivity {
    if let Some(prev) = prev_state {
        if prev != step_state {
            if step_state == StepState::Done {
                return StepActivity::Passed;
            }
            if step_state == StepState::Failed {
                return StepActivity::Failed;
            }
        }
    }

    match step_index {
        // Build
        0 => {
            if card.status == CardStatus::Ready && step_state == StepState::Todo {
                return StepActivity::Ready;
            }
            if card.status == CardStatus::Blocked {
                return StepActivity::Waiting;
            }
            if step_state != StepState::Current {
                return StepActivity::Idle;
            }
            let owner = card
                .owner_session_id
                .as_deref()
                .and_then(|oid| sessions.iter().find(|s| s.id == oid));
            match owner.map(|s| s.state) {
                Some(SessionState::Running | SessionState::Starting) => StepActivity::Running,
                Some(SessionState::Queued | SessionState::WaitingPermission) => StepActivity::Waiting,
                _ => StepActivity::Idle,
            }
        }
        // Gates
        1 => {
            if step_state != StepState::Current {
                return StepActivity::Idle;
            }
            match card.gate_run.as_ref().map(|g| g.status) {
                Some(GateStatus::Running) => StepActivity::Running,
                Some(GateStatus::Pending) => StepActivity::Waiting,
                _ => StepActivity::Idle,
            }
        }
        // Review
        2 => {
            if step_state != StepState::Current {
                return StepActivity::Idle;
            }
            if reviewer_is_running(card, sessions, personas) {
                StepActivity::Running
            } else {
                StepActivity::Waiting
            }
        }
        // Done
        _ => StepActivity::Idle,
    }
}

fn reviewer_is_running(
    card: &Card,
    sessions: &[SessionSummary],
    personas: &[PersonaSummary],
) -> bool {
    let owner_id = card.owner_session_id.as_deref();
    sessions.iter().any(|s| {
        if !matches!(s.state, SessionState::Running | SessionState::Starting) {
            return false;
        }
        if owner_id == Some(s.id.as_str()) {
            return false;
        }
        let is_reviewer = personas
            .iter()
            .find(|p| p.id == s.persona_id)
            .is_some_and(|p| p.role == "revisor" || p.role == "verificador");
        let on_card_verdict = card.verdicts.iter().any(|v| {
            matches!(&v.by, Actor::Session { session_id, .. } if session_id == &s.id)
        });
        let assigned = card.assignees.iter().any(|a| a == &s.persona_id);
        is_reviewer && (s.project_dir == card.project_dir || on_card_verdict || assigned)
    })
}

/// Tooltip text for a pipeline step: "<Step> · <status>" (State 11).
pub fn step_tooltip(
    step_index: usize,
    card: &Card,
    step_state: StepState,
    activity: StepActivity,
) -> String {
    let name = STEP_NAMES.get(step_index).copied().unwrap_or("Step");
    let detail: String = match step_state {
        StepState::Done => tr("done").to_string(),
        StepState::Todo => {
            if activity == StepActivity::Ready {
                tr("ready to start").to_string()
            } else {
                tr("pending").to_string()
            }
        }
        StepState::Failed => match step_index {
            0 if card.status == CardStatus::Blocked => tr("blocked").to_string(),
            1 if card.gate_failures > 0 => {
                fill(tr("{} failed"), &[&card.gate_failures.to_string()])
            }
            _ => tr("failed").to_string(),
        },
        StepState::Current => match step_index {
            0 => match activity {
                StepActivity::Waiting => tr("queued").to_string(),
                _ => tr("in progress").to_string(),
            },
            1 => match activity {
                StepActivity::Running => tr("running").to_string(),
                _ => tr("pending").to_string(),
            },
            2 => match activity {
                StepActivity::Running => tr("reviewing").to_string(),
                _ => tr("waiting for a reviewer").to_string(),
            },
            _ => tr("pending").to_string(),
        },
    };
    format!("{name} · {detail}")
}

/// Why a card currently needs the user's attention (State 13).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CardNeedsYou {
    Permission,
    Question,
    ConfirmDone,
}

impl CardNeedsYou {
    pub fn label(self) -> &'static str {
        match self {
            Self::Permission => tr("Permission pending"),
            Self::Question => tr("Question for you"),
            Self::ConfirmDone => tr("Confirm it's done"),
        }
    }
}

/// Pure decision for whether a board card needs the user and why (State 13).
pub fn card_needs_you(
    card: &Card,
    sessions: &[SessionSummary],
    permissions: &[PermissionRequest],
    questions: &QuestionsState,
) -> Option<CardNeedsYou> {
    let mut card_sids: Vec<&str> = Vec::new();
    if let Some(oid) = card.owner_session_id.as_deref() {
        card_sids.push(oid);
    }
    if let Some(arena) = card.arena.as_ref() {
        for att in &arena.attempts {
            card_sids.push(att.session_id.as_str());
        }
    }
    for v in &card.verdicts {
        if let Actor::Session { session_id, .. } = &v.by {
            card_sids.push(session_id.as_str());
        }
    }
    // Include child sessions spawned by any of the card's sessions.
    let direct_len = card_sids.len();
    for s in sessions {
        if let Some(parent) = s.parent_session_id.as_deref() {
            if card_sids[..direct_len].contains(&parent) {
                card_sids.push(s.id.as_str());
            }
        }
    }

    if permissions.iter().any(|p| card_sids.contains(&p.session_id.as_str())) {
        return Some(CardNeedsYou::Permission);
    }
    if questions.pending().any(|q| card_sids.contains(&q.session_id.as_str())) {
        return Some(CardNeedsYou::Question);
    }
    if sessions
        .iter()
        .any(|s| card_sids.contains(&s.id.as_str()) && s.state == SessionState::WaitingPermission)
    {
        return Some(CardNeedsYou::Permission);
    }
    if card.status == CardStatus::Verified {
        return Some(CardNeedsYou::ConfirmDone);
    }
    if can_direct_done(card) {
        return Some(CardNeedsYou::ConfirmDone);
    }
    None
}
