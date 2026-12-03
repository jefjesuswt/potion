use crate::protocol::persona::{PersonaProfile, CLAUDE, OPENCODE};
use crate::state::app_state::AppState;
use crate::ui::personas::persona_id_from_name;
use crate::ui::phase4_inputs::{
    Phase4Inputs, read_input, read_textarea, write_input, write_textarea,
};
use gpui_kit::{App, Context, Window};

pub fn new_persona_draft(state: &AppState) -> PersonaProfile {
    let model = state
        .models
        .iter()
        .find(|m| m.runtime == CLAUDE)
        .map(|m| m.value.clone())
        .unwrap_or_else(|| "sonnet".to_string());
    PersonaProfile {
        id: String::new(),
        name: String::new(),
        role: "worker".to_string(),
        runtime: CLAUDE.to_string(),
        model,
        agent: None,
        effort: None,
        permission_mode: Default::default(),
        tools: Default::default(),
        max_turns: 60,
        color: Some("ember".to_string()),
        shape: Some("cloud".to_string()),
        reflect: false,
        soul: String::new(),
        memory: String::new(),
    }
}

pub fn apply_profile_inputs(profile: &mut PersonaProfile, inputs: &Phase4Inputs, cx: &App) {
    profile.name = read_input(&inputs.persona_name, cx).trim().to_string();
    let agent = read_input(&inputs.persona_agent, cx).trim().to_string();
    profile.agent = (profile.runtime == OPENCODE && !agent.is_empty()).then_some(agent);
    if let Some(n) = read_input(&inputs.persona_max_turns, cx).trim().parse::<u32>().ok().filter(|n| *n > 0) {
        profile.max_turns = n;
    }
    profile.tools.allow = lines(&read_textarea(&inputs.persona_allow, cx));
    profile.tools.deny = lines(&read_textarea(&inputs.persona_deny, cx));
    profile.soul = read_textarea(&inputs.persona_soul, cx);
    profile.memory = read_textarea(&inputs.persona_memory, cx);
    // A persona keeps its folder id when renamed; only a new one takes it from the name.
    if profile.id.is_empty() {
        profile.id = persona_id_from_name(&profile.name);
    }
}

fn lines(text: &str) -> Vec<String> {
    text.lines().map(str::trim).filter(|l| !l.is_empty()).map(String::from).collect()
}

pub fn fill_persona_inputs<V: 'static>(
    inputs: &Phase4Inputs,
    profile: &PersonaProfile,
    window: &mut Window,
    cx: &mut Context<V>,
) {
    write_input(&inputs.persona_name, profile.name.clone(), window, cx);
    write_input(&inputs.persona_agent, profile.agent.clone().unwrap_or_default(), window, cx);
    write_input(&inputs.persona_max_turns, profile.max_turns.to_string(), window, cx);
    write_textarea(&inputs.persona_allow, profile.tools.allow.join("\n"), window, cx);
    write_textarea(&inputs.persona_deny, profile.tools.deny.join("\n"), window, cx);
    write_textarea(&inputs.persona_soul, profile.soul.clone(), window, cx);
    write_textarea(&inputs.persona_memory, profile.memory.clone(), window, cx);
}
