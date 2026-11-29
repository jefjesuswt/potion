pub use super::pipeline_activity::{
    card_needs_you, step_activity, step_tooltip, CardNeedsYou, StepActivity, STEP_NAMES, STEP_SLUGS,
};
use crate::protocol::board::{
    Card, CardStatus, GateRun, GateStage, GateStatus, VerdictValue,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StepState {
    Done,
    Current,
    Failed,
    Todo,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RetryLevel {
    None,
    Warn,
    Alert,
}

pub const RETRY_ALERT: u32 = 3;

/// Computes the 4-stage pipeline (`Build · Gates · Review · Done`) matching `FeedbackLoop.kt`.
pub fn pipeline_steps(card: &Card) -> Option<[(&'static str, StepState); 4]> {
    let r = retries_count(card);
    // Backlog sin empezar: sin tira. Ready sí la lleva, con Build «preparado» (pulso).
    if card.status == CardStatus::Backlog && r == 0 && card.gate_run.is_none() {
        return None;
    }

    let after = matches!(
        card.status,
        CardStatus::Review | CardStatus::Verified | CardStatus::Done
    );
    let last_verdict = card.verdicts.last().map(|v| v.verdict);

    let gates = match card.gate_run.as_ref().map(|g| g.status) {
        None => {
            if after {
                StepState::Done
            } else {
                StepState::Todo
            }
        }
        Some(GateStatus::Pending | GateStatus::Running) => StepState::Current,
        Some(GateStatus::Failed) => StepState::Failed,
        Some(GateStatus::Passed) => StepState::Done,
    };

    let build = if card.status == CardStatus::Blocked {
        StepState::Failed
    } else if matches!(card.status, CardStatus::Backlog | CardStatus::Ready) {
        StepState::Todo
    } else if after || gates == StepState::Done {
        StepState::Done
    } else {
        StepState::Current
    };

    let review = if matches!(card.status, CardStatus::Verified | CardStatus::Done)
        || last_verdict == Some(VerdictValue::PASS)
    {
        StepState::Done
    } else if last_verdict.is_some() {
        StepState::Failed
    } else if card.status == CardStatus::Review {
        StepState::Current
    } else {
        StepState::Todo
    };

    let done = if card.status == CardStatus::Done {
        StepState::Done
    } else {
        StepState::Todo
    };

    Some([
        ("Build", build),
        ("Gates", gates),
        ("Review", review),
        ("Done", done),
    ])
}

/// Consecutive gate failures plus `FAIL` verdicts since the last `PASS`.
pub fn retries_count(card: &Card) -> u32 {
    let mut fails_since_pass: u32 = 0;
    for v in card.verdicts.iter().rev() {
        if v.verdict == VerdictValue::PASS {
            break;
        }
        if v.verdict == VerdictValue::FAIL {
            fails_since_pass += 1;
        }
    }
    card.gate_failures + fails_since_pass
}

pub fn retry_level(n: u32) -> RetryLevel {
    if n >= RETRY_ALERT {
        RetryLevel::Alert
    } else if n >= 1 {
        RetryLevel::Warn
    } else {
        RetryLevel::None
    }
}

/// One-line deterministic gate summary matching `GateRunView.kt`.
pub fn gate_summary(run: &GateRun, failures: u32) -> String {
    let total = run.steps.len();
    let passed = run
        .steps
        .iter()
        .filter(|s| s.status == GateStatus::Passed)
        .count();
    let turn = if run.stage == Some(GateStage::Turn) {
        "Turn · "
    } else {
        ""
    };
    let core = match run.status {
        GateStatus::Running => format!("Gates {passed}/{total}…"),
        GateStatus::Passed => format!("Gates {passed}/{total} ✓"),
        GateStatus::Failed => {
            let failed_name = run
                .steps
                .iter()
                .find(|s| s.status == GateStatus::Failed)
                .map(|s| s.name.as_str())
                .unwrap_or("gates");
            if failures > 1 {
                format!("✕ {failed_name} · {failures}× in a row")
            } else {
                format!("✕ {failed_name}")
            }
        }
        GateStatus::Pending => "Gates pending".to_string(),
    };
    let prefix = run
        .only
        .as_deref()
        .map(|o| format!("Re-ran {o} · "))
        .unwrap_or_default();
    format!("{prefix}{turn}{core}")
}

pub fn gate_duration(ms: i64) -> String {
    if ms < 1_000 {
        format!("{ms}ms")
    } else if ms < 60_000 {
        format!("{:.1}s", ms as f64 / 1_000.0)
    } else {
        format!("{}m {:02}s", ms / 60_000, (ms / 1_000) % 60)
    }
}
