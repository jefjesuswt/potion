//! The one reaction on screen (docs/features/ludico.md): any view raises it with [`react`]; the shell
//! observes [`ReactionBus`] and draws the chip with the persona it knows. A new reaction replaces the
//! current one; each lasts 2.5 s.
use super::{mode, pick_now, Moment, Pick};
use crate::protocol::persona::PersonaSummary;
use gpui_kit::{App, BorrowAppContext, Global};
use std::time::Duration;

pub const REACTION_MS: u64 = 2500;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ActiveReaction {
    /// Grows with each reaction: a timer only clears the reaction it started with.
    pub generation: u64,
    pub moment: Moment,
    /// None: Potion's own mascot (USER.md).
    pub persona_id: Option<String>,
}

impl ActiveReaction {
    /// The persona (if the team has it) and what to show, in the current mode and language.
    pub fn resolve<'a>(&self, personas: &'a [PersonaSummary]) -> (Option<&'a PersonaSummary>, Pick) {
        let persona = self.persona_id.as_deref().and_then(|id| personas.iter().find(|p| p.id == id));
        (persona, pick_now(mode::current(), self.moment, persona.map(|p| p.role.as_str())))
    }
}

#[derive(Default)]
pub struct ReactionBus {
    pub current: Option<ActiveReaction>,
    generation: u64,
}

impl Global for ReactionBus {}

/// Shows the reaction for `moment` about the persona `persona_id` (None: Potion).
pub fn react(moment: Moment, persona_id: Option<String>, cx: &mut App) {
    cx.default_global::<ReactionBus>();
    // `update_global` (not `global_mut`) so the shell's `observe_global` redraws.
    let generation = cx.update_global::<ReactionBus, _>(|bus, _| {
        bus.generation += 1;
        bus.current = Some(ActiveReaction { generation: bus.generation, moment, persona_id });
        bus.generation
    });
    cx.spawn(async move |cx| {
        cx.background_executor().timer(Duration::from_millis(REACTION_MS)).await;
        let _ = cx.update(|cx| {
            if current(cx).is_some_and(|r| r.generation == generation) {
                cx.update_global::<ReactionBus, _>(|bus, _| bus.current = None);
            }
        });
    })
    .detach();
}

/// The reaction on screen now, if any.
pub fn current(cx: &App) -> Option<&ActiveReaction> {
    cx.try_global::<ReactionBus>().and_then(|b| b.current.as_ref())
}
