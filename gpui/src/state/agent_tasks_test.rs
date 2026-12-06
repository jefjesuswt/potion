//! docs/features/chats-de-agentes.md: your chats vs agent tasks with the protocol fixtures.
use super::agent_tasks::{agent_tasks, involves, is_yours, origin_label, running_count, task_personas};
use crate::protocol::models::{SessionState, SessionSummary, StartedBy};
use crate::protocol::persona::PersonaSummary;
use crate::state::environments_test::example;

/// The fixture plus, for state 4, «Review: Pantalla de login» (Vera, idle, opened by the hub).
pub(crate) fn sessions_with_review() -> Vec<SessionSummary> {
    let mut all: Vec<SessionSummary> = example("sessions.json");
    let mut review = all.iter().find(|s| s.id == "s-vera-1").unwrap().clone();
    review.id = "s-vera-review".into();
    review.title = "Vera · Review: Pantalla de login".into();
    review.state = SessionState::Idle;
    review.parent_session_id = None;
    review.started_by = Some(StartedBy::Review);
    review.updated_at = 1;
    all.push(review);
    all
}

fn ids(v: &[&SessionSummary]) -> Vec<String> {
    v.iter().map(|s| s.id.clone()).collect()
}

#[test]
fn your_chats_and_the_tasks_in_order_with_their_origin() {
    let all: Vec<SessionSummary> = example("sessions.json");
    let personas: Vec<PersonaSummary> = example("personas.json");
    // 1. Yours: plan fase 2 and bug del carrito.
    let yours: Vec<&str> = all.iter().filter(|s| is_yours(s)).map(|s| s.id.as_str()).collect();
    assert_eq!(yours, ["s-ada-1", "s-kai-2"]);
    // 2. Tasks: waiting for permission, then working (none), then newest first; 1 running.
    let tasks = agent_tasks(&all, |_| false);
    assert_eq!(ids(&tasks), ["s-kai-1", "s-kai-3", "s-vera-1"]);
    assert_eq!(running_count(&tasks), 1);
    for t in &tasks {
        assert_eq!(origin_label(t, &all, &personas).as_deref(), Some("from Ada"));
    }
    // A question puts a task first too.
    let asked = agent_tasks(&all, |s| s.id == "s-vera-1");
    assert_eq!(ids(&asked)[..2], ["s-kai-1", "s-vera-1"]);
}

#[test]
fn persona_chips_and_the_hub_origin() {
    let all = sessions_with_review();
    let personas: Vec<PersonaSummary> = example("personas.json");
    let tasks = agent_tasks(&all, |_| false);
    // 3. Vera: only her own tasks; Ada: those she opened.
    let vera: Vec<&str> = tasks.iter().filter(|s| involves(s, "vera", &all, &personas)).map(|s| s.title.as_str()).collect();
    assert_eq!(vera, ["Vera · verificar login", "Vera · Review: Pantalla de login"]);
    assert_eq!(tasks.iter().filter(|s| involves(s, "ada", &all, &personas)).count(), 3);
    let chips: Vec<&str> = task_personas(&tasks, &all, &personas).iter().map(|p| p.name.as_str()).collect();
    assert_eq!(chips, ["Ada", "Kai", "Vera"]);
    // 4. Review: a task with «Review», not yours.
    let review = all.iter().find(|s| s.id == "s-vera-review").unwrap();
    assert!(!is_yours(review));
    assert_eq!(origin_label(review, &all, &personas).as_deref(), Some("Review"));
}

#[test]
fn an_old_hub_without_started_by_uses_the_parent() {
    // 7. Absent: a parent makes it a task; otherwise it is yours.
    let mut all: Vec<SessionSummary> = example("sessions.json");
    for s in &mut all {
        s.started_by = None;
    }
    let yours: Vec<&str> = all.iter().filter(|s| is_yours(s)).map(|s| s.id.as_str()).collect();
    assert_eq!(yours, ["s-ada-1", "s-kai-2"]);
    assert_eq!(all[1].started_by(), StartedBy::Agent);
}
