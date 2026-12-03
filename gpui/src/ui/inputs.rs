//! Text controls of the persona, routine, knowledge and pairing forms, and helpers to read and fill them.
use crate::ui::kit::{localized_input, localized_textarea};
use gpui_kit::component::input::{InputState, TextareaState};
use gpui_kit::{AppContext, Context, Entity, Window};

/// Text controls of the persona editor.
pub struct PersonaInputs {
    pub persona_name: Entity<InputState>,
    pub persona_agent: Entity<InputState>,
    pub persona_max_turns: Entity<InputState>,
    pub persona_allow: Entity<TextareaState>,
    pub persona_deny: Entity<TextareaState>,
    pub persona_soul: Entity<TextareaState>,
    pub persona_memory: Entity<TextareaState>,
}

impl PersonaInputs {
    pub fn new<V: 'static>(window: &mut Window, cx: &mut Context<V>) -> Self {
        Self {
            persona_name: localized_input(window, cx, "Name"),
            persona_agent: localized_input(window, cx, "build, plan, revisor…"),
            persona_max_turns: input(window, cx, "60"),
            persona_allow: localized_textarea(window, cx, "One per line: Read, Bash(git status)…", 3),
            persona_deny: localized_textarea(window, cx, "One per line: Bash(rm -rf *)…", 3),
            persona_soul: localized_textarea(window, cx, "Who they are and how they work", 6),
            persona_memory: localized_textarea(window, cx, "One line per memory", 4),
        }
    }
}

/// Text controls of the routine editor.
pub struct RoutineInputs {
    pub routine_name: Entity<InputState>,
    pub routine_project: Entity<InputState>,
    pub routine_cron: Entity<InputState>,
    pub routine_once: Entity<InputState>,
    pub routine_timezone: Entity<InputState>,
    pub routine_command: Entity<InputState>,
    pub routine_hour: Entity<InputState>,
    pub routine_minute: Entity<InputState>,
    pub routine_every: Entity<InputState>,
    pub routine_prompt: Entity<TextareaState>,
}

impl RoutineInputs {
    pub fn new<V: 'static>(window: &mut Window, cx: &mut Context<V>) -> Self {
        Self {
            routine_name: localized_input(window, cx, "Routine name"),
            routine_project: localized_input(window, cx, "/path/to/project"),
            routine_cron: input(window, cx, "0 9 * * 1-5"),
            routine_once: input(window, cx, "2026-12-04 10:00"),
            routine_timezone: localized_input(window, cx, "Hub's time zone"),
            routine_command: input(window, cx, "git status"),
            routine_hour: input(window, cx, "9"),
            routine_minute: input(window, cx, "0"),
            routine_every: input(window, cx, "60"),
            routine_prompt: localized_textarea(window, cx, "What the routine should do", 5),
        }
    }
}

/// Text controls of Settings → Knowledge: USER.md and the unfolded persona's MEMORY.md.
pub struct KnowledgeInputs {
    pub user_profile: Entity<TextareaState>,
    pub knowledge_memory: Entity<TextareaState>,
}

impl KnowledgeInputs {
    pub fn new<V: 'static>(window: &mut Window, cx: &mut Context<V>) -> Self {
        Self {
            user_profile: localized_textarea(window, cx, "I am…, I prefer…, I usually…", 6),
            knowledge_memory: localized_textarea(window, cx, "One line per memory", 6),
        }
    }
}

/// Text controls to pair this app with a hub: its WebSocket URL and the PIN.
pub struct PairingInputs {
    pub pairing_ws: Entity<InputState>,
    pub pairing_pin: Entity<InputState>,
}

impl PairingInputs {
    pub fn new<V: 'static>(window: &mut Window, cx: &mut Context<V>) -> Self {
        Self { pairing_ws: input(window, cx, "ws://127.0.0.1:7317/ws"), pairing_pin: input(window, cx, "123456") }
    }
}

fn input<V: 'static>(window: &mut Window, cx: &mut Context<V>, placeholder: &'static str) -> Entity<InputState> {
    cx.new(|cx| InputState::new(window, cx).placeholder(placeholder))
}

pub fn read_input(entity: &Entity<InputState>, cx: &gpui_kit::App) -> String {
    entity.read(cx).value().to_string()
}

pub fn read_textarea(entity: &Entity<TextareaState>, cx: &gpui_kit::App) -> String {
    entity.read(cx).value().to_string()
}

pub fn write_input<V: 'static>(
    entity: &Entity<InputState>,
    text: impl Into<gpui_kit::SharedString>,
    window: &mut Window,
    cx: &mut Context<V>,
) {
    let text: gpui_kit::SharedString = text.into();
    entity.update(cx, |state, cx| state.set_value(text, window, cx));
}

pub fn write_textarea<V: 'static>(
    entity: &Entity<TextareaState>,
    text: impl Into<gpui_kit::SharedString>,
    window: &mut Window,
    cx: &mut Context<V>,
) {
    let text: gpui_kit::SharedString = text.into();
    entity.update(cx, |state, cx| state.set_value(text, window, cx));
}
