use crate::i18n::tr;
use crate::protocol::debate::{Debate, DebateEnd, DebateStatus};
use crate::protocol::models::{SessionState, SessionSummary};
use crate::protocol::persona::PersonaSummary;
use crate::ui::kit::PopoverState;
use gpui_kit::component::input::{InputEvent, InputState};
use gpui_kit::{Context, Entity, Subscription, Window};
use std::collections::HashSet;

/// UI-only state of the sidebar: search box, expanded personas and floating menus ("+" and nav).
pub struct SidebarUi {
    pub search: Entity<InputState>,
    pub expanded: HashSet<String>,
    pub plus: PopoverState,
    pub nav: PopoverState,
    /// Menu of the environment selector.
    pub env: PopoverState,
    /// The agent tasks list replaces your list (`agent_tasks_list`).
    pub tasks_open: bool,
    /// Persona chip chosen in that list.
    pub tasks_persona: Option<String>,
    _sub: Subscription,
}

impl SidebarUi {
    pub fn new<V: 'static>(window: &mut Window, cx: &mut Context<V>) -> Self {
        let search = crate::ui::kit::localized_input(window, cx, "Search");
        let sub = cx.subscribe_in(&search, window, |_, _, event, _, cx| {
            if matches!(event, InputEvent::Change) {
                cx.notify();
            }
        });
        Self { search, expanded: HashSet::new(), plus: PopoverState::new(cx), nav: PopoverState::new(cx), env: PopoverState::new(cx), tasks_open: false, tasks_persona: None, _sub: sub }
    }

}

/// One persona with its sessions, newest first (Compose `PersonaGroup`).
pub struct PersonaGroup<'a> {
    pub persona: &'a PersonaSummary,
    pub sessions: Vec<&'a SessionSummary>,
}

/// Coordinator first, then the rest by latest activity; the query keeps a persona whole when it
/// matches (name, role, model) or only the sessions that match (title, project).
pub fn persona_groups<'a>(
    personas: &'a [PersonaSummary],
    sessions: &'a [SessionSummary],
    debates: &[Debate],
    query: &str,
) -> Vec<PersonaGroup<'a>> {
    let in_debates: HashSet<&str> = debates.iter().flat_map(|d| d.session_ids.values().map(String::as_str)).collect();
    let q = query.trim().to_lowercase();
    let hit = |s: &str| s.to_lowercase().contains(&q);
    let mut groups: Vec<PersonaGroup> = personas
        .iter()
        .filter_map(|p| {
            let mut own: Vec<&SessionSummary> = sessions
                .iter()
                .filter(|s| s.persona_id == p.id && !in_debates.contains(s.id.as_str()) && !session_label(&s.title).starts_with("Debate: "))
                .collect();
            own.sort_by_key(|s| std::cmp::Reverse(s.updated_at));
            if q.is_empty() || hit(&p.name) || hit(&p.role) || hit(&p.model) {
                return Some(PersonaGroup { persona: p, sessions: own });
            }
            own.retain(|s| hit(&s.title) || hit(&s.project_dir));
            (!own.is_empty()).then_some(PersonaGroup { persona: p, sessions: own })
        })
        .collect();
    let latest = |g: &PersonaGroup| g.sessions.first().map_or(0, |s| s.updated_at);
    groups.sort_by_key(|g| (!is_coordinator(g.persona), std::cmp::Reverse(latest(g))));
    groups
}

/// Loose sessions (or any session whose `persona_id` is not in `personas.list`), newest first.
pub fn loose_sessions<'a>(
    personas: &[PersonaSummary],
    sessions: &'a [SessionSummary],
    debates: &[Debate],
    query: &str,
) -> Vec<&'a SessionSummary> {
    let in_debates: HashSet<&str> = debates
        .iter()
        .flat_map(|d| d.session_ids.values().map(String::as_str))
        .collect();
    let known_personas: HashSet<&str> = personas.iter().map(|p| p.id.as_str()).collect();
    let q = query.trim().to_lowercase();
    let hit = |s: &str| s.to_lowercase().contains(&q);
    let mut out: Vec<&SessionSummary> = sessions
        .iter()
        .filter(|s| {
            !in_debates.contains(s.id.as_str())
                && !session_label(&s.title).starts_with("Debate: ")
                && (s.is_loose() || !known_personas.contains(s.persona_id.as_str()))
        })
        .filter(|s| {
            q.is_empty()
                || hit(&s.title)
                || hit(&s.project_dir)
                || s.loose_runtime().is_some_and(|rt| hit(rt.display_name()) || hit(rt.as_str()))
                || hit(&s.persona_id)
        })
        .collect();
    out.sort_by_key(|s| std::cmp::Reverse(s.updated_at));
    out
}

/// Session title without the hub's "Persona · " prefix (Compose `sessionLabel`).
pub fn session_label(title: &str) -> String {
    let label = title.split_once(" · ").map_or(title, |(_, rest)| rest);
    if label.trim().is_empty() { tr("Session").into() } else { label.to_string() }
}

pub fn filter_debates<'a>(debates: &'a [Debate], query: &str) -> Vec<&'a Debate> {
    let q = query.trim().to_lowercase();
    debates
        .iter()
        .filter(|d| {
            q.is_empty()
                || d.topic.to_lowercase().contains(&q)
                || d.goal.question().is_some_and(|g| g.to_lowercase().contains(&q))
        })
        .collect()
}

pub fn is_coordinator(p: &PersonaSummary) -> bool {
    p.role == "coordinador"
}

/// Visible role name, like Compose's `roleLabel`: the role id in persona.yaml is the file name in roles/ (Spanish),
/// so the bundled ones get their English name. Others are shown as written, capitalized.
pub fn role_label(role: &str) -> String {
    let known = match role {
        "coordinador" => Some("Coordinator"),
        "worker" => Some("Worker"),
        "verificador" => Some("Verifier"),
        "revisor" => Some("Reviewer"),
        _ => None,
    };
    if let Some(name) = known {
        return tr(name).to_string();
    }
    let mut chars = role.chars();
    chars.next().map_or_else(String::new, |f| f.to_uppercase().chain(chars).collect())
}

pub fn session_state_label(state: SessionState) -> &'static str {
    match state {
        SessionState::Queued => tr("Queued"),
        SessionState::Starting => tr("Starting"),
        SessionState::Idle => tr("Ready"),
        SessionState::Running => tr("Working"),
        SessionState::WaitingPermission => tr("Waiting for permission"),
        SessionState::Stopped => tr("Stopped"),
        SessionState::Error => tr("Error"),
    }
}

pub fn debate_subtitle(d: &Debate) -> String {
    if d.status == DebateStatus::Running {
        return format!("{} · {} {}", tr("Running"), tr("round"), d.round);
    }
    match d.ended_by {
        Some(end) => format!("{} · {}", tr("Closed"), debate_end_label(end)),
        None => tr("Closed").into(),
    }
}

/// Why a debate ended (Compose `DebateEnd.label`).
pub fn debate_end_label(end: DebateEnd) -> &'static str {
    match end {
        DebateEnd::Coordinator => tr("The coordinator closed it"),
        DebateEnd::AllPassed => tr("Everyone passed"),
        DebateEnd::OthersPassed => tr("Everyone else passed"),
        DebateEnd::MaxTurns => tr("Out of turns"),
        DebateEnd::User => tr("You closed it"),
        DebateEnd::Error => tr("Error"),
        DebateEnd::Interrupted => tr("Interrupted"),
    }
}

/// Short duration for tight rows ("now", "3 min", "2 h", "4 d").
pub fn duration_short(mins: i64) -> String {
    match mins.max(0) {
        0 => tr("now").into(),
        1..=59 => format!("{mins} min"),
        60..=1439 => format!("{} h", mins / 60),
        m => format!("{} d", m / 1440),
    }
}

/// Short age for tight rows ("now", "3 min", "2 h"), `now`/`then` in epoch millis.
pub fn ago(then: i64, now: i64) -> String {
    duration_short((now - then).max(0) / 60_000)
}

/// Age as a phrase ("just now", "9h ago" / "hace 9 h"), like Claude's artifact cards.
pub fn ago_phrase(then: i64, now: i64) -> String {
    let mins = (now - then).max(0) / 60_000;
    if mins == 0 {
        return tr("just now").into();
    }
    tr("{} ago").replace("{}", &ago(then, now))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn persona(id: &str, role: &str) -> PersonaSummary {
        PersonaSummary {
            id: id.into(), name: id.into(), role: role.into(), model: "sonnet".into(), color: None, shape: None,
            effort: None, permission_mode: Default::default(), runtime: "claude".into(), memory_chars: None,
        }
    }

    fn session(id: &str, persona: &str, title: &str, at: i64) -> SessionSummary {
        SessionSummary {
            node_id: None,
            id: id.into(), persona_id: persona.into(), kind: None, runtime: None, project_dir: "/p".into(), environment: None, title: title.into(),
            state: SessionState::Idle, parent_session_id: None, started_by: None, preview: None, model: String::new(),
            effort: None, permission_mode: Default::default(), created_at: at, updated_at: at,
        }
    }

    #[test]
    fn coordinator_first_then_by_activity_and_query_filters_sessions() {
        let ps = vec![persona("kai", "worker"), persona("rex", "revisor"), persona("ada", "coordinador")];
        let ss = vec![session("s1", "kai", "arreglar login", 10), session("s2", "rex", "revisar", 20)];
        let order: Vec<&str> = persona_groups(&ps, &ss, &[], "").iter().map(|g| g.persona.id.as_str()).collect();
        assert_eq!(order, ["ada", "rex", "kai"]);

        let hits = persona_groups(&ps, &ss, &[], "login");
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].sessions[0].id, "s1");
        assert_eq!(persona_groups(&ps, &ss, &[], "REX")[0].sessions.len(), 1);
    }

    #[test]
    fn ages_and_labels() {
        assert_eq!(ago(0, 30_000), "now");
        assert_eq!(ago_phrase(0, 30_000), "just now");
        assert_eq!(ago_phrase(0, 9 * 3_600_000), "9 h ago");
        assert_eq!(ago(0, 5 * 60_000), "5 min");
        assert_eq!(ago(0, 3 * 3_600_000), "3 h");
        assert_eq!(ago(0, 2 * 86_400_000), "2 d");
        // English app: the Spanish role ids get their English name (like Compose's roleLabel).
        assert_eq!(role_label("coordinador"), "Coordinator");
        assert_eq!(role_label("verificador"), "Verifier");
        assert_eq!(role_label("revisor"), "Reviewer");
        assert_eq!(role_label("tester"), "Tester");
        assert_eq!(session_label("Ada · cómo andas?"), "cómo andas?");
        assert_eq!(session_label("Debate: x"), "Debate: x");
    }
}
