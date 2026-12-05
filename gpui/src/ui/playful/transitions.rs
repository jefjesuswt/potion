//! Which hub changes deserve a reaction (docs/features/ludico.md, «Cuándo salta cada momento»): only a
//! transition seen live, so a card or routine the app didn't know before never reacts.
use super::Moment;
use crate::protocol::board::{Actor, Card, CardStatus, GateStatus};
use crate::protocol::routine::{Routine, RoutineRunStatus};

/// A moment and the persona it's about (None: Potion's own mascot).
pub type Reaction = (Moment, Option<String>);

/// `board.changed`: the card became verified, or a full gate run finished.
pub fn card_reactions(prev: Option<&Card>, card: &Card) -> Vec<Reaction> {
    let Some(prev) = prev else { return Vec::new() };
    let mut out = Vec::new();
    if card.status == CardStatus::Verified && prev.status != CardStatus::Verified {
        let verifier = card.verdicts.last().and_then(|v| match &v.by {
            Actor::Session { persona_id, .. } => Some(persona_id.clone()),
            Actor::Human => None,
        });
        out.push((Moment::CardVerified, verifier));
    }
    if let Some(run) = card.gate_run.as_ref().filter(|r| r.only.is_none()) {
        let moment = match run.status {
            GateStatus::Passed => Some(Moment::GatesPassed),
            GateStatus::Failed => Some(Moment::GatesFailed),
            _ => None,
        };
        let finished_now = prev.gate_run.as_ref().is_none_or(|p| p.status == GateStatus::Running || p.started_at != run.started_at);
        if let Some(moment) = moment.filter(|_| finished_now) {
            out.push((moment, card.assignees.first().cloned()));
        }
    }
    out
}

/// `routine.changed`: a run ended well (a new success, or the first one after another status).
pub fn routine_reaction(prev: Option<&Routine>, routine: &Routine) -> Option<Reaction> {
    let prev = prev?;
    let ok = routine.last_status == Some(RoutineRunStatus::Success);
    let new_run = prev.last_status != Some(RoutineRunStatus::Success) || prev.last_run_at != routine.last_run_at;
    (ok && new_run).then(|| (Moment::RoutineDone, Some(routine.persona_id.clone())))
}
