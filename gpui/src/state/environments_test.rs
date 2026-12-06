//! docs/features/selector-environment.md: model, options and filter with the protocol fixtures.
use super::environments::{card_env, env_label, session_env, EnvChoice, EnvOptions};
use crate::protocol::board::Card;
use crate::protocol::models::SessionSummary;
use std::path::PathBuf;

const POTION: &str = "/home/user/coding/potion";
const KITTO: &str = "/home/user/coding/kitto";

pub(crate) fn example<T: serde::de::DeserializeOwned>(name: &str) -> T {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../protocol/examples").join(name);
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}

/// The fixtures plus, for state 3, one card in kitto («Carrito: total con descuento»).
pub(crate) fn fixtures() -> (Vec<SessionSummary>, Vec<Card>) {
    let sessions: Vec<SessionSummary> = example("sessions.json");
    let mut cards: Vec<Card> = example("board.json");
    let mut kitto = cards[0].clone();
    kitto.id = "card-kitto".into();
    kitto.title = "Carrito: total con descuento".into();
    kitto.project_dir = KITTO.into();
    kitto.environment = Some(KITTO.into());
    kitto.updated_at = 1;
    cards.push(kitto);
    (sessions, cards)
}

#[test]
fn null_means_no_environment_and_missing_means_the_folder() {
    let (sessions, cards) = fixtures();
    let wt = sessions.iter().find(|s| s.id == "s-kai-1").unwrap();
    assert_eq!(session_env(wt), Some(POTION), "the worker's worktree belongs to its repo");

    let mut old = wt.clone();
    old.environment = None;
    assert_eq!(session_env(&old), Some("/home/user/.potion/worktrees/potion-kai1"), "old hub: projectDir (state 8)");
    let mut chat = wt.clone();
    chat.environment = Some(None);
    assert_eq!(session_env(&chat), None);
    let parsed: SessionSummary = serde_json::from_str(
        r#"{"id":"x","personaId":"p","projectDir":"/home/u/.potion/chats/x","environment":null,"title":"t","state":"idle","createdAt":1,"updatedAt":1}"#,
    )
    .unwrap();
    assert_eq!(parsed.environment, Some(None), "null is kept apart from missing");
    assert_eq!(serde_json::to_value(&parsed).unwrap()["environment"], serde_json::Value::Null);

    let card2 = cards.iter().find(|c| c.id == "card-2").unwrap();
    assert!(card2.environment.is_none());
    assert_eq!(card_env(card2), POTION, "a card without environment uses its projectDir");
}

#[test]
fn options_newest_first_with_none_only_when_a_chat_has_no_folder() {
    let (mut sessions, cards) = fixtures();
    let opts = EnvOptions::build(&sessions, &cards, &EnvChoice::All);
    let labels: Vec<&str> = opts.envs.iter().map(|o| o.label.as_str()).collect();
    assert_eq!(labels, ["potion", "kitto"]);
    assert!(!opts.has_none);

    sessions[2].environment = Some(None);
    sessions[2].updated_at = i64::MAX;
    let opts = EnvOptions::build(&sessions, &[], &EnvChoice::All);
    assert!(opts.has_none);
    assert_eq!(opts.envs.len(), 1, "kitto had only that chat");

    // The chosen one stays until another is picked.
    let gone = EnvChoice::Env("/x/gone".into());
    let opts = EnvOptions::build(&sessions, &[], &gone);
    assert_eq!(opts.label_of(&gone), Some("gone"));
}

#[test]
fn same_folder_name_gets_the_folder_above() {
    let all = ["/home/user/coding/potion", "/tmp/potion", "/home/user/coding/kitto"];
    assert_eq!(env_label(all[0], &all), "coding/potion");
    assert_eq!(env_label(all[1], &all), "tmp/potion");
    assert_eq!(env_label(all[2], &all), "kitto");
}

#[test]
fn a_choice_filters_sessions_and_cards() {
    let (sessions, cards) = fixtures();
    let potion = EnvChoice::Env(POTION.into());
    let kept: Vec<&str> = sessions.iter().filter(|s| potion.keeps(session_env(s))).map(|s| s.id.as_str()).collect();
    assert_eq!(kept, ["s-ada-1", "s-kai-1", "s-vera-1", "s-kai-3"]);
    assert_eq!(cards.iter().filter(|c| potion.keeps(Some(card_env(c)))).count(), 7);
    let kitto = EnvChoice::Env(KITTO.into());
    assert_eq!(cards.iter().filter(|c| kitto.keeps(Some(card_env(c)))).count(), 1);
    assert_eq!(sessions.iter().filter(|s| EnvChoice::All.keeps(session_env(s))).count(), 5);
    assert_eq!(sessions.iter().filter(|s| EnvChoice::NoEnv.keeps(session_env(s))).count(), 0);
}

#[test]
fn the_choice_is_saved_as_one_line() {
    for c in [EnvChoice::All, EnvChoice::NoEnv, EnvChoice::Env(KITTO.into())] {
        assert_eq!(EnvChoice::from_code(&format!("{}\n", c.code())), c);
    }
    assert_eq!(EnvChoice::from_code("??"), EnvChoice::All);
    assert_eq!(EnvChoice::Env(KITTO.into()).dir(), Some(KITTO));
}
