//! Playful mode, phase 1: reactions (docs/features/ludico.md, decision 0043). The phrases come from
//! `protocol/examples/reactions.json`, shared with Android; this module only picks one.
pub mod bus;
pub mod mode;
pub mod transitions;

#[cfg(test)]
mod playful_test;

pub use bus::{react, ActiveReaction, ReactionBus};
pub use mode::PlayfulMode;

use crate::i18n::{lang, Lang};
pub use crate::ui::mascot::MascotReaction;
use serde::Deserialize;
use std::collections::HashMap;
use std::sync::OnceLock;

/// The moments that get a reaction (ids of `reactions.json`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Moment {
    MemorySaved,
    UserSaved,
    LearningApproved,
    CompactionApproved,
    LearningRejected,
    CardVerified,
    GatesPassed,
    GatesFailed,
    PlanApproved,
    RoutineDone,
    PersonaSaved,
}

impl Moment {
    pub const ALL: [Moment; 11] = [
        Self::MemorySaved, Self::UserSaved, Self::LearningApproved, Self::CompactionApproved, Self::LearningRejected,
        Self::CardVerified, Self::GatesPassed, Self::GatesFailed, Self::PlanApproved, Self::RoutineDone, Self::PersonaSaved,
    ];

    pub fn id(self) -> &'static str {
        match self {
            Self::MemorySaved => "memory_saved",
            Self::UserSaved => "user_saved",
            Self::LearningApproved => "learning_approved",
            Self::CompactionApproved => "compaction_approved",
            Self::LearningRejected => "learning_rejected",
            Self::CardVerified => "card_verified",
            Self::GatesPassed => "gates_passed",
            Self::GatesFailed => "gates_failed",
            Self::PlanApproved => "plan_approved",
            Self::RoutineDone => "routine_done",
            Self::PersonaSaved => "persona_saved",
        }
    }
}

/// What a reaction shows: the text, whether there is a mascot, and its action (only in `Full`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Pick {
    pub text: String,
    pub mascot: bool,
    pub action: Option<MascotReaction>,
}

/// The phrase for a mode, moment and persona role, in the app's language. Pure: no randomness.
pub fn pick(mode: PlayfulMode, moment: Moment, role: Option<&str>, language: Lang) -> Pick {
    let entry = table().get(moment.id()).expect("every moment is in reactions.json");
    let say = |p: &Phrase| if language == Lang::Es { p.es.clone() } else { p.en.clone() };
    match mode {
        PlayfulMode::Off => Pick { text: say(&entry.off), mascot: false, action: None },
        PlayfulMode::Subtle => Pick { text: say(&entry.base), mascot: true, action: None },
        PlayfulMode::Full => {
            let voice = role.and_then(|r| entry.classes.get(r)).unwrap_or(&entry.base);
            Pick { text: say(voice), mascot: true, action: Some(entry.action) }
        }
    }
}

/// Like [`pick`], in the language the app shows now.
pub fn pick_now(mode: PlayfulMode, moment: Moment, role: Option<&str>) -> Pick {
    pick(mode, moment, role, lang())
}

#[derive(Debug, Clone, Deserialize)]
struct Phrase {
    en: String,
    es: String,
}

#[derive(Debug, Clone, Deserialize)]
struct Entry {
    id: String,
    action: MascotReaction,
    off: Phrase,
    base: Phrase,
    /// One voice per class, keyed by role id (`coordinador`, `worker`, `verificador`, `revisor`).
    #[serde(flatten)]
    classes: HashMap<String, Phrase>,
}

#[derive(Deserialize)]
struct Table {
    moments: Vec<Entry>,
}

const SOURCE: &str = include_str!("../../../../protocol/examples/reactions.json");

fn table() -> &'static HashMap<String, Entry> {
    static TABLE: OnceLock<HashMap<String, Entry>> = OnceLock::new();
    TABLE.get_or_init(|| {
        let t: Table = serde_json::from_str(SOURCE).expect("reactions.json is valid");
        t.moments.into_iter().map(|e| (e.id.clone(), e)).collect()
    })
}
