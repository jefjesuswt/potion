//! Your chats and agent tasks (docs/features/chats-de-agentes.md): which sessions you opened, which
//! ones an agent or the hub opened, their order, origin and filters. Pure, no UI.
use crate::i18n::{fill, tr};
use crate::protocol::models::{SessionState, SessionSummary, StartedBy};
use crate::protocol::persona::PersonaSummary;

/// A session you opened (the only ones in your list and the persona groups).
pub fn is_yours(s: &SessionSummary) -> bool {
    s.started_by() == StartedBy::You
}

/// The rest, ordered: waiting for you (`waits_for_you`: a permission or question), then working,
/// then newest first.
pub fn agent_tasks<'a>(sessions: &'a [SessionSummary], waits_for_you: impl Fn(&SessionSummary) -> bool) -> Vec<&'a SessionSummary> {
    let mut out: Vec<&SessionSummary> = sessions.iter().filter(|s| !is_yours(s)).collect();
    let rank = |s: &SessionSummary| {
        if s.state == SessionState::WaitingPermission || waits_for_you(s) {
            0
        } else if s.state.is_busy() {
            1
        } else {
            2
        }
    };
    out.sort_by_key(|s| (rank(s), std::cmp::Reverse(s.updated_at)));
    out
}

/// How many tasks are working now («{n} running»).
pub fn running_count(tasks: &[&SessionSummary]) -> usize {
    tasks.iter().filter(|s| s.state.is_busy()).count()
}

/// Persona of the session that opened `s`, looked up in `all` (every session, whatever the filter).
fn launcher<'a>(s: &SessionSummary, all: &[SessionSummary], personas: &'a [PersonaSummary]) -> Option<&'a PersonaSummary> {
    let parent = all.iter().find(|p| Some(&p.id) == s.parent_session_id.as_ref())?;
    personas.iter().find(|p| p.id == parent.persona_id)
}

/// Where a task comes from: «from Ada» (the parent session's persona), «Review», «Arena», «Debate», «Routine».
pub fn origin_label(s: &SessionSummary, all: &[SessionSummary], personas: &[PersonaSummary]) -> Option<String> {
    match s.started_by() {
        StartedBy::You => None,
        StartedBy::Agent => launcher(s, all, personas).map(|p| fill(tr("from {}"), &[&p.name])),
        StartedBy::Review => Some(tr("Review").into()),
        StartedBy::Arena => Some(tr("Arena").into()),
        StartedBy::Debate => Some(tr("Debate").into()),
        StartedBy::Routine => Some(tr("Routine").into()),
    }
}

/// Whether a task belongs to `persona_id`: its own session, or one that persona opened.
pub fn involves(s: &SessionSummary, persona_id: &str, all: &[SessionSummary], personas: &[PersonaSummary]) -> bool {
    s.persona_id == persona_id || launcher(s, all, personas).is_some_and(|p| p.id == persona_id)
}

/// The personas with a chip: those that run or opened some task, in the personas' order.
pub fn task_personas<'a>(tasks: &[&SessionSummary], all: &[SessionSummary], personas: &'a [PersonaSummary]) -> Vec<&'a PersonaSummary> {
    personas.iter().filter(|p| tasks.iter().any(|s| involves(s, &p.id, all, personas))).collect()
}
