//! Borrador de una rutina en el editor: de la rutina a los campos y de los campos al borrador que se guarda.

use crate::i18n::tr;
use crate::protocol::routine::{Routine, RoutineDraft, RoutineSchedule};
use crate::ui::phase4_inputs::{read_input, read_textarea, write_input, write_textarea, Phase4Inputs};
use crate::ui::routine_time::{format_local_datetime, parse_local_datetime};
use crate::ui::routines_editor::ScheduleKind;
use gpui_kit::{App, Context, Window};

pub fn draft_from_routine(r: &Routine) -> RoutineDraft {
    RoutineDraft {
        id: Some(r.id.clone()),
        name: r.name.clone(),
        persona_id: r.persona_id.clone(),
        project_dir: r.project_dir.clone(),
        prompt: r.prompt.clone(),
        schedule: r.schedule.clone(),
        enabled: r.enabled,
        timezone: r.timezone.clone(),
        access: r.access.clone(),
        missed_runs: r.missed_runs,
        notify: r.notify,
    }
}

pub fn new_routine_draft(persona_id: String) -> RoutineDraft {
    RoutineDraft {
        id: None,
        name: String::new(),
        persona_id,
        project_dir: None,
        prompt: String::new(),
        schedule: RoutineSchedule::Cron { expr: "0 9 * * 1-5".into() },
        enabled: true,
        timezone: None,
        access: Default::default(),
        missed_runs: Default::default(),
        notify: Default::default(),
    }
}

/// Un horario por defecto de ese tipo, con la hora que ya hubiera en los campos.
pub fn schedule_of_kind(kind: ScheduleKind, inputs: &Phase4Inputs, now: i64, cx: &App) -> RoutineSchedule {
    let hour = parse_num(&read_input(&inputs.routine_hour, cx), 0, 23).unwrap_or(9) as u8;
    let minute = parse_num(&read_input(&inputs.routine_minute, cx), 0, 59).unwrap_or(0) as u8;
    match kind {
        ScheduleKind::Daily => RoutineSchedule::Daily { hour, minute },
        ScheduleKind::Weekly => RoutineSchedule::Weekly { day_of_week: 1, hour, minute },
        ScheduleKind::Interval => RoutineSchedule::Interval { every_minutes: parse_num(&read_input(&inputs.routine_every, cx), 1, 10_080).unwrap_or(60) },
        ScheduleKind::Cron => RoutineSchedule::Cron { expr: non_empty(read_input(&inputs.routine_cron, cx)).unwrap_or_else(|| format!("{minute} {hour} * * 1-5")) },
        ScheduleKind::Once => RoutineSchedule::Once { at: parse_local_datetime(&read_input(&inputs.routine_once, cx)).unwrap_or(now + 3_600_000) },
    }
}

/// Lee los campos y completa el borrador. Error en el idioma de la app si algo falta o no se entiende.
pub fn apply_routine_inputs(draft: &mut RoutineDraft, inputs: &Phase4Inputs, cx: &App) -> Result<(), String> {
    let name = read_input(&inputs.routine_name, cx).trim().to_string();
    if name.is_empty() {
        return Err(tr("The routine needs a name.").to_string());
    }
    if draft.persona_id.is_empty() {
        return Err(tr("Pick a persona for the routine.").to_string());
    }
    let prompt = read_textarea(&inputs.routine_prompt, cx);
    if prompt.trim().is_empty() {
        return Err(tr("Say what the routine should do.").to_string());
    }
    let bad = |what: &str| format!("{}: {what}", tr("Check the schedule"));
    let hm = || -> Result<(u8, u8), String> {
        let h = parse_num(&read_input(&inputs.routine_hour, cx), 0, 23).ok_or_else(|| bad(tr("hour 0–23")))?;
        let m = parse_num(&read_input(&inputs.routine_minute, cx), 0, 59).ok_or_else(|| bad(tr("minute 0–59")))?;
        Ok((h as u8, m as u8))
    };
    draft.schedule = match &draft.schedule {
        RoutineSchedule::Daily { .. } => {
            let (hour, minute) = hm()?;
            RoutineSchedule::Daily { hour, minute }
        }
        RoutineSchedule::Weekly { day_of_week, .. } => {
            let (hour, minute) = hm()?;
            RoutineSchedule::Weekly { day_of_week: *day_of_week, hour, minute }
        }
        RoutineSchedule::Interval { .. } => RoutineSchedule::Interval {
            every_minutes: parse_num(&read_input(&inputs.routine_every, cx), 1, 10_080).ok_or_else(|| bad(tr("minutes 1–10080")))?,
        },
        RoutineSchedule::Cron { .. } => RoutineSchedule::Cron { expr: non_empty(read_input(&inputs.routine_cron, cx)).ok_or_else(|| bad(tr("write a cron expression")))? },
        RoutineSchedule::Once { .. } => RoutineSchedule::Once {
            at: parse_local_datetime(&read_input(&inputs.routine_once, cx)).ok_or_else(|| bad(tr("use YYYY-MM-DD HH:MM")))?,
        },
    };
    let project = read_input(&inputs.routine_project, cx).trim().to_string();
    draft.name = name;
    draft.prompt = prompt;
    draft.project_dir = (!project.is_empty()).then_some(project);
    draft.timezone = non_empty(read_input(&inputs.routine_timezone, cx));
    Ok(())
}

pub fn fill_routine_inputs<V: 'static>(inputs: &Phase4Inputs, draft: &RoutineDraft, window: &mut Window, cx: &mut Context<V>) {
    write_input(&inputs.routine_name, draft.name.clone(), window, cx);
    write_input(&inputs.routine_project, draft.project_dir.clone().unwrap_or_default(), window, cx);
    write_textarea(&inputs.routine_prompt, draft.prompt.clone(), window, cx);
    write_input(&inputs.routine_timezone, draft.timezone.clone().unwrap_or_default(), window, cx);
    write_input(&inputs.routine_command, String::new(), window, cx);
    let (hour, minute) = match &draft.schedule {
        RoutineSchedule::Daily { hour, minute } | RoutineSchedule::Weekly { hour, minute, .. } => (*hour, *minute),
        _ => (9, 0),
    };
    write_input(&inputs.routine_hour, hour.to_string(), window, cx);
    write_input(&inputs.routine_minute, format!("{minute:02}"), window, cx);
    let every = if let RoutineSchedule::Interval { every_minutes } = &draft.schedule { *every_minutes } else { 60 };
    write_input(&inputs.routine_every, every.to_string(), window, cx);
    let cron = if let RoutineSchedule::Cron { expr } = &draft.schedule { expr.clone() } else { "0 9 * * 1-5".into() };
    write_input(&inputs.routine_cron, cron, window, cx);
    let once = if let RoutineSchedule::Once { at } = &draft.schedule { format_local_datetime(*at) } else { String::new() };
    write_input(&inputs.routine_once, once, window, cx);
}

fn parse_num(raw: &str, min: u32, max: u32) -> Option<u32> {
    raw.trim().parse::<u32>().ok().filter(|v| (min..=max).contains(v))
}

fn non_empty(s: String) -> Option<String> {
    let t = s.trim();
    (!t.is_empty()).then(|| t.to_string())
}
