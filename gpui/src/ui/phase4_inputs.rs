use crate::i18n::tr;
use gpui_kit::component::input::{InputState, TextareaState};
use gpui_kit::{AppContext, Context, Entity, Window};

/// Cached text controls used by the Phase 4 screens.
pub struct Phase4Inputs {
    pub persona_name: Entity<InputState>,
    pub persona_agent: Entity<InputState>,
    pub persona_max_turns: Entity<InputState>,
    pub persona_allow: Entity<TextareaState>,
    pub persona_deny: Entity<TextareaState>,
    pub persona_soul: Entity<TextareaState>,
    pub persona_memory: Entity<TextareaState>,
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
    pub user_profile: Entity<TextareaState>,
    pub knowledge_memory: Entity<TextareaState>,
    pub pairing_ws: Entity<InputState>,
    pub pairing_pin: Entity<InputState>,
}

impl Phase4Inputs {
    pub fn new<V: 'static>(window: &mut Window, cx: &mut Context<V>) -> Self {
        Self {
            persona_name: input(window, cx, tr("Name")),
            persona_agent: input(window, cx, tr("build, plan, revisor…")),
            persona_max_turns: input(window, cx, "60"),
            persona_allow: textarea(window, cx, tr("One per line: Read, Bash(git status)…"), 3),
            persona_deny: textarea(window, cx, tr("One per line: Bash(rm -rf *)…"), 3),
            persona_soul: textarea(window, cx, tr("Who they are and how they work"), 6),
            persona_memory: textarea(window, cx, tr("One line per memory"), 4),
            routine_name: input(window, cx, tr("Routine name")),
            routine_project: input(window, cx, tr("/path/to/project")),
            routine_cron: input(window, cx, "0 9 * * 1-5"),
            routine_once: input(window, cx, "2026-12-04 10:00"),
            routine_timezone: input(window, cx, tr("Hub's time zone")),
            routine_command: input(window, cx, "git status"),
            routine_hour: input(window, cx, "9"),
            routine_minute: input(window, cx, "0"),
            routine_every: input(window, cx, "60"),
            routine_prompt: textarea(window, cx, tr("What the routine should do"), 5),
            user_profile: textarea(window, cx, tr("I am…, I prefer…, I usually…"), 6),
            knowledge_memory: textarea(window, cx, tr("One line per memory"), 6),
            pairing_ws: input(window, cx, "ws://127.0.0.1:7317/ws"),
            pairing_pin: input(window, cx, "123456"),
        }
    }

    pub fn refresh_placeholders<V: 'static>(&self, window: &mut Window, cx: &mut Context<V>) {
        set_input_placeholder(&self.persona_name, tr("Name"), window, cx);
        set_input_placeholder(&self.persona_agent, tr("build, plan, revisor…"), window, cx);
        set_textarea_placeholder(&self.persona_allow, tr("One per line: Read, Bash(git status)…"), window, cx);
        set_textarea_placeholder(&self.persona_deny, tr("One per line: Bash(rm -rf *)…"), window, cx);
        set_textarea_placeholder(&self.persona_soul, tr("Who they are and how they work"), window, cx);
        set_textarea_placeholder(&self.persona_memory, tr("One line per memory"), window, cx);
        set_input_placeholder(&self.routine_name, tr("Routine name"), window, cx);
        set_input_placeholder(&self.routine_project, tr("/path/to/project"), window, cx);
        set_textarea_placeholder(&self.routine_prompt, tr("What the routine should do"), window, cx);
        set_textarea_placeholder(&self.user_profile, tr("I am…, I prefer…, I usually…"), window, cx);
        set_textarea_placeholder(&self.knowledge_memory, tr("One line per memory"), window, cx);
    }
}

fn set_input_placeholder<V: 'static>(
    entity: &Entity<InputState>,
    placeholder: &'static str,
    window: &mut Window,
    cx: &mut Context<V>,
) {
    entity.update(cx, |s, cx| s.set_placeholder(placeholder, window, cx));
}

fn set_textarea_placeholder<V: 'static>(
    entity: &Entity<TextareaState>,
    placeholder: &'static str,
    window: &mut Window,
    cx: &mut Context<V>,
) {
    entity.update(cx, |s, cx| s.set_placeholder(placeholder, window, cx));
}

fn input<V: 'static>(
    window: &mut Window,
    cx: &mut Context<V>,
    placeholder: &'static str,
) -> Entity<InputState> {
    cx.new(|cx| InputState::new(window, cx).placeholder(placeholder))
}

fn textarea<V: 'static>(
    window: &mut Window,
    cx: &mut Context<V>,
    placeholder: &'static str,
    rows: usize,
) -> Entity<TextareaState> {
    cx.new(|cx| TextareaState::new(window, cx).placeholder(placeholder).rows(rows))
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
