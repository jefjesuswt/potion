//! Playful mode, phase 1 (docs/features/ludico.md): the pure pick, the transitions that react, and the
//! chip in the real shell for states 1–4 and 6.
use super::transitions::{card_reactions, routine_reaction};
use super::{mode, pick, react, MascotReaction, Moment, PlayfulMode};
use crate::client::ws::HubClient;
use crate::client::{Backoff, BoxFuture, HubConnection, HubSocket};
use crate::i18n::Lang;
use crate::protocol::board::Card;
use crate::protocol::persona::PersonaSummary;
use crate::protocol::routine::Routine;
use crate::state::app_state::SettingsSection;
use crate::stores::InMemorySeqStore;
use crate::ui::shell::ShellView;
use crate::ui::sidebar::SidebarHost;
use gpui_kit::test::TestWindowExt;
use gpui_kit::{AnyWindowHandle, AppContext, Entity, TestAppContext, WindowOptions};
use std::sync::Arc;
use std::time::Duration;

#[test]
fn every_moment_has_its_phrases_and_mascot_action() {
    for m in Moment::ALL {
        for mode in PlayfulMode::ALL {
            let p = pick(mode, m, None, Lang::En);
            assert!(!p.text.is_empty(), "{m:?} {mode:?}");
            assert_eq!(p.mascot, mode != PlayfulMode::Off);
            assert_eq!(p.action.is_some(), mode == PlayfulMode::Full);
        }
    }
    assert_eq!(pick(PlayfulMode::Full, Moment::CardVerified, None, Lang::En).action, Some(MascotReaction::Celebrate));
    assert_eq!(pick(PlayfulMode::Full, Moment::GatesFailed, None, Lang::En).action, Some(MascotReaction::ShakeHead));
}

#[test]
fn the_mode_picks_the_voice_off_base_or_class() {
    let memory = |mode, role| pick(mode, Moment::MemorySaved, role, Lang::En).text;
    assert_eq!(memory(PlayfulMode::Off, Some("worker")), "Saved");
    assert_eq!(memory(PlayfulMode::Subtle, Some("worker")), "Got it, I'll remember.");
    assert_eq!(memory(PlayfulMode::Full, Some("worker")), "Filed in my toolbox.");
    assert_eq!(memory(PlayfulMode::Full, Some("coordinador")), "Noted in the plan.");
    assert_eq!(memory(PlayfulMode::Full, Some("verificador")), "Recorded and checked.");
    assert_eq!(memory(PlayfulMode::Full, Some("revisor")), "Wisdom kept.");
    // No class (USER.md) or a role of the user's own: the base phrase.
    assert_eq!(memory(PlayfulMode::Full, Some("bardo")), "Got it, I'll remember.");
    assert_eq!(pick(PlayfulMode::Full, Moment::UserSaved, None, Lang::En).text, "Now I know you a bit better.");
    assert_eq!(pick(PlayfulMode::Full, Moment::CardVerified, Some("verificador"), Lang::Es).text, "Comprobado dos veces.");
    assert_eq!(pick(PlayfulMode::Off, Moment::GatesPassed, Some("worker"), Lang::Es).text, "Gates superados");
}

fn card(raw: serde_json::Value) -> Card {
    let base = serde_json::json!({
        "id": "c1", "projectDir": "/p", "title": "T", "body": "", "status": "review", "assignees": ["kai"],
        "evidence": [], "verdicts": [], "comments": [], "createdAt": 1, "updatedAt": 1,
    });
    let mut merged = base.as_object().unwrap().clone();
    merged.extend(raw.as_object().unwrap().clone());
    serde_json::from_value(serde_json::Value::Object(merged)).unwrap()
}

fn gate(status: &str, started: i64, only: Option<&str>) -> serde_json::Value {
    let mut g = serde_json::json!({ "status": status, "steps": [], "startedAt": started });
    if let Some(o) = only {
        g["only"] = o.into();
    }
    g
}

#[test]
fn a_card_reacts_only_on_a_transition_it_saw() {
    let verdict = serde_json::json!([{ "id": "v1", "verdict": "PASS", "reason": "ok", "evidenceIds": [],
        "by": { "kind": "session", "sessionId": "s", "personaId": "vera" }, "createdAt": 2 }]);
    let review = card(serde_json::json!({}));
    let verified = card(serde_json::json!({ "status": "verified", "verdicts": verdict }));
    assert!(card_reactions(None, &verified).is_empty(), "first load: no reaction");
    assert_eq!(card_reactions(Some(&review), &verified), vec![(Moment::CardVerified, Some("vera".into()))]);
    assert!(card_reactions(Some(&verified), &verified).is_empty(), "already verified");

    let running = card(serde_json::json!({ "gateRun": gate("running", 10, None) }));
    let passed = card(serde_json::json!({ "gateRun": gate("passed", 10, None) }));
    let failed = card(serde_json::json!({ "gateRun": gate("failed", 20, None) }));
    assert_eq!(card_reactions(Some(&running), &passed), vec![(Moment::GatesPassed, Some("kai".into()))]);
    assert_eq!(card_reactions(Some(&passed), &failed), vec![(Moment::GatesFailed, Some("kai".into()))]);
    assert!(card_reactions(Some(&passed), &passed).is_empty(), "same run again");
    let single = card(serde_json::json!({ "gateRun": gate("passed", 30, Some("tests")) }));
    assert!(card_reactions(Some(&running), &single).is_empty(), "re-running one gate isn't a full pass");
}

fn routine(status: Option<&str>, last_run: Option<i64>) -> Routine {
    let raw = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../protocol/examples/routines.json")).unwrap();
    let mut list: Vec<serde_json::Value> = serde_json::from_str(&raw).unwrap();
    let mut r = list.remove(0);
    r["personaId"] = "kai".into();
    r["lastStatus"] = status.map_or(serde_json::Value::Null, Into::into);
    r["lastRunAt"] = last_run.map_or(serde_json::Value::Null, Into::into);
    serde_json::from_value(r).unwrap()
}

#[test]
fn a_routine_reacts_when_a_run_ends_well() {
    let running = routine(Some("running"), Some(5));
    let ok = routine(Some("success"), Some(5));
    assert_eq!(routine_reaction(Some(&running), &ok), Some((Moment::RoutineDone, Some("kai".into()))));
    assert_eq!(routine_reaction(None, &ok), None);
    assert_eq!(routine_reaction(Some(&ok), &ok), None);
    assert!(routine_reaction(Some(&ok), &routine(Some("success"), Some(9))).is_some(), "another good run");
    assert_eq!(routine_reaction(Some(&running), &routine(Some("error"), Some(5))), None);
}

struct NoSocket;
impl HubSocket for NoSocket {
    fn connect(&self, _: &str) -> BoxFuture<'_, Result<Box<dyn HubConnection>, String>> {
        Box::pin(async { Err("offline".to_string()) })
    }
}

fn kai() -> PersonaSummary {
    serde_json::from_value(serde_json::json!({"id": "kai", "name": "Kai", "role": "worker", "model": "sonnet"})).unwrap()
}

fn open_shell(cx: &mut TestAppContext) -> (AnyWindowHandle, Entity<ShellView>) {
    cx.update(gpui_kit::init);
    let client = HubClient::new(Arc::new(NoSocket), None, Arc::new(InMemorySeqStore::new(None)), Backoff::default(), Duration::from_secs(5));
    let (w, view) = cx.update(|cx| {
        gpui_kit::open_window(WindowOptions::default(), cx, move |window, cx| cx.new(|cx| ShellView::new(client, window, cx))).unwrap()
    });
    view.update(cx, |v, cx| {
        v.state.personas = vec![kai()].into();
        cx.notify();
    });
    (w.into(), view)
}

/// (chip shown, mascot shown, texts) after a render.
fn chip(w: AnyWindowHandle, cx: &mut TestAppContext) -> (bool, bool, Vec<String>) {
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        let texts = gpui_kit::base::test_support::texts(win).into_iter().map(|t| t.text().to_string()).collect();
        (win.try_find("reaction_chip").is_some(), win.try_find("reaction_mascot").is_some(), texts)
    })
    .unwrap()
}

#[gpui_kit::test]
fn reactions_follow_the_mode_replace_each_other_and_fade(cx: &mut TestAppContext) {
    let (w, _view) = open_shell(cx);

    // 1 · Full: Kai's mascot nods and says it in the worker's voice.
    mode::set(PlayfulMode::Full);
    cx.update(|cx| react(Moment::MemorySaved, Some("kai".into()), cx));
    let (shown, mascot, texts) = chip(w, cx);
    assert!(shown && mascot);
    assert!(texts.iter().any(|t| t == "Filed in my toolbox."), "{texts:?}");

    // 2 · Subtle: still mascot, base phrase.
    mode::set(PlayfulMode::Subtle);
    cx.update(|cx| react(Moment::MemorySaved, Some("kai".into()), cx));
    let (shown, mascot, texts) = chip(w, cx);
    assert!(shown && mascot);
    assert!(texts.iter().any(|t| t == "Got it, I'll remember."));

    // 3 · Off: one neutral line, no mascot.
    mode::set(PlayfulMode::Off);
    cx.update(|cx| react(Moment::MemorySaved, Some("kai".into()), cx));
    let (shown, mascot, texts) = chip(w, cx);
    assert!(shown && !mascot);
    assert!(texts.iter().any(|t| t == "Saved"));

    // 4 · Two in a row: one chip, the last phrase.
    mode::set(PlayfulMode::Subtle);
    cx.update(|cx| {
        react(Moment::LearningApproved, Some("kai".into()), cx);
        react(Moment::LearningRejected, Some("kai".into()), cx);
    });
    let (_, _, texts) = chip(w, cx);
    assert!(texts.iter().any(|t| t == "Fair enough, forgotten."));
    assert!(!texts.iter().any(|t| t == "Learned something new!"));
    assert_eq!(texts.iter().filter(|t| *t == "Fair enough, forgotten.").count(), 1);

    // It goes away after 2.5 s.
    cx.background_executor.advance_clock(Duration::from_millis(super::bus::REACTION_MS + 100));
    cx.run_until_parked();
    assert!(!chip(w, cx).0, "the reaction fades after 2.5 s");
}

#[gpui_kit::test]
fn settings_general_has_the_playful_mode(cx: &mut TestAppContext) {
    let (w, view) = open_shell(cx);
    assert_eq!(mode::current(), PlayfulMode::Subtle, "the default is Subtle");
    cx.update_window(w, |_, win, cx| {
        view.update(cx, |v, cx| SidebarHost::on_open_settings_at(v, SettingsSection::General, win, cx));
        win.render_frame(cx);
        assert!(win.try_find("settings_playful_mode").is_some());
        let texts: Vec<String> = gpui_kit::base::test_support::texts(win).into_iter().map(|t| t.text().to_string()).collect();
        // The three segments are buttons (their labels aren't test texts): the row and its title are.
        assert!(texts.iter().any(|t| t == "Playful mode"), "{texts:?}");
    })
    .unwrap();
}
