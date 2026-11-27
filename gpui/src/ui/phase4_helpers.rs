use crate::i18n::tr;
use crate::protocol::persona::{PersonaProfile, CLAUDE, OPENCODE};
use crate::protocol::routine::{Routine, RoutineDraft, RoutineSchedule};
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

pub fn draft_from_routine(routine: &Routine) -> RoutineDraft {
    RoutineDraft {
        id: Some(routine.id.clone()),
        name: routine.name.clone(),
        persona_id: routine.persona_id.clone(),
        project_dir: routine.project_dir.clone(),
        prompt: routine.prompt.clone(),
        schedule: routine.schedule.clone(),
        enabled: routine.enabled,
    }
}

pub fn apply_routine_inputs(
    draft: &mut RoutineDraft,
    inputs: &Phase4Inputs,
    cx: &App,
) -> Result<(), String> {
    let name = read_input(&inputs.routine_name, cx).trim().to_string();
    if name.is_empty() {
        return Err(tr("The routine needs a name.").to_string());
    }
    let persona_id = read_input(&inputs.routine_persona, cx).trim().to_string();
    if persona_id.is_empty() {
        return Err(tr("Pick a persona for the routine.").to_string());
    }
    let project = read_input(&inputs.routine_project, cx).trim().to_string();
    let prompt = read_textarea(&inputs.routine_prompt, cx);
    if prompt.trim().is_empty() {
        return Err(tr("The routine needs a prompt.").to_string());
    }
    let hour = parse_u8(&read_input(&inputs.routine_hour, cx), "hora", 23)?;
    let minute = parse_u8(&read_input(&inputs.routine_minute, cx), "minuto", 59)?;
    let every = parse_u32(&read_input(&inputs.routine_every, cx), "intervalo", 10080)?;

    draft.name = name;
    draft.persona_id = persona_id;
    draft.project_dir = (!project.is_empty()).then_some(project);
    draft.prompt = prompt;
    draft.schedule = match &draft.schedule {
        RoutineSchedule::Daily { .. } => RoutineSchedule::Daily { hour, minute },
        RoutineSchedule::Weekly { day_of_week, .. } => RoutineSchedule::Weekly {
            day_of_week: *day_of_week,
            hour,
            minute,
        },
        RoutineSchedule::Interval { .. } => RoutineSchedule::Interval {
            every_minutes: every.max(1),
        },
    };
    Ok(())
}

pub fn fill_routine_inputs<V: 'static>(
    inputs: &Phase4Inputs,
    draft: &RoutineDraft,
    window: &mut Window,
    cx: &mut Context<V>,
) {
    write_input(&inputs.routine_name, draft.name.clone(), window, cx);
    write_input(
        &inputs.routine_persona,
        draft.persona_id.clone(),
        window,
        cx,
    );
    write_input(
        &inputs.routine_project,
        draft.project_dir.clone().unwrap_or_default(),
        window,
        cx,
    );
    write_textarea(
        &inputs.routine_prompt,
        draft.prompt.clone(),
        window,
        cx,
    );
    let (hour, minute, every) = match &draft.schedule {
        RoutineSchedule::Daily { hour, minute } => (*hour, *minute, 60),
        RoutineSchedule::Weekly { hour, minute, .. } => (*hour, *minute, 60),
        RoutineSchedule::Interval { every_minutes } => (9, 0, *every_minutes),
    };
    write_input(&inputs.routine_hour, hour.to_string(), window, cx);
    write_input(&inputs.routine_minute, minute.to_string(), window, cx);
    write_input(&inputs.routine_every, every.to_string(), window, cx);
}

pub fn current_hour_minute(inputs: &Phase4Inputs, cx: &App) -> (u8, u8) {
    let hour = parse_u8(&read_input(&inputs.routine_hour, cx), "hora", 23).unwrap_or(9);
    let minute = parse_u8(&read_input(&inputs.routine_minute, cx), "minuto", 59).unwrap_or(0);
    (hour, minute)
}

pub fn current_interval(inputs: &Phase4Inputs, cx: &App) -> u32 {
    parse_u32(&read_input(&inputs.routine_every, cx), "intervalo", 10080)
        .unwrap_or(60)
        .max(1)
}

fn parse_u8(raw: &str, field: &str, max: u8) -> Result<u8, String> {
    raw.trim()
        .parse::<u8>()
        .ok()
        .filter(|v| *v <= max)
        .ok_or_else(|| format!("{field}: {} (0–{max}).", tr("invalid")))
}

fn parse_u32(raw: &str, field: &str, max: u32) -> Result<u32, String> {
    raw.trim()
        .parse::<u32>()
        .ok()
        .filter(|v| *v >= 1 && *v <= max)
        .ok_or_else(|| format!("{field}: {} (1–{max}).", tr("invalid")))
}
