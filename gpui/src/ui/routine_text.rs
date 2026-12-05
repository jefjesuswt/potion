//! Textos de una rutina, sin interfaz: el horario en palabras y su cron, el estado de la tarjeta y la última corrida.

use crate::i18n::{fill, tr};
use crate::protocol::routine::{Routine, RoutineMissedRuns, RoutineNotify, RoutineRunStatus, RoutineSchedule};
use crate::ui::routine_time::format_local_day;
use crate::ui::sidebar_state::{ago_phrase, duration_short};

/// Nombre corto del día con la convención del hub (`Date.getDay()`: 0 = domingo … 6 = sábado), igual que cron.
pub fn weekday_name(day: u8) -> &'static str {
    match day {
        0 => tr("Sun"),
        1 => tr("Mon"),
        2 => tr("Tue"),
        3 => tr("Wed"),
        4 => tr("Thu"),
        5 => tr("Fri"),
        6 => tr("Sat"),
        _ => "?",
    }
}

fn weekday_long(day: u8) -> &'static str {
    match day {
        0 => tr("Sunday"),
        1 => tr("Monday"),
        2 => tr("Tuesday"),
        3 => tr("Wednesday"),
        4 => tr("Thursday"),
        5 => tr("Friday"),
        6 => tr("Saturday"),
        _ => "?",
    }
}

pub fn month_name(month: u8) -> &'static str {
    const M: [&str; 12] = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    M.get(usize::from(month.saturating_sub(1))).map_or("?", |m| tr(m))
}

/// El horario en palabras: «Every day at 09:00», «Every Friday at 17:30», «Every 2 hours», «Weekdays at 09:00».
pub fn describe_schedule(schedule: &RoutineSchedule) -> String {
    let hm = |h: u8, m: u8| format!("{h:02}:{m:02}");
    match schedule {
        RoutineSchedule::Daily { hour, minute } => fill(tr("Every day at {}"), &[&hm(*hour, *minute)]),
        RoutineSchedule::Weekly { day_of_week, hour, minute } => {
            fill(tr("Every {} at {}"), &[weekday_long(*day_of_week), &hm(*hour, *minute)])
        }
        RoutineSchedule::Interval { every_minutes } => match *every_minutes {
            60 => tr("Every hour").to_string(),
            m if m % 60 == 0 => fill(tr("Every {} hours"), &[&(m / 60).to_string()]),
            1 => tr("Every minute").to_string(),
            m => fill(tr("Every {} minutes"), &[&m.to_string()]),
        },
        RoutineSchedule::Cron { expr } => describe_cron(expr).unwrap_or_else(|| tr("Custom schedule").to_string()),
        RoutineSchedule::Once { at } => fill(tr("Once on {}"), &[&format_local_day(*at)]),
    }
}

/// Los crones más comunes en palabras; el resto, None («Custom schedule»).
fn describe_cron(expr: &str) -> Option<String> {
    let f: Vec<&str> = expr.split_whitespace().collect();
    let [min, hour, dom, mon, dow] = f.as_slice() else { return None };
    let (m, h) = (min.parse::<u8>().ok(), hour.parse::<u8>().ok());
    if *dom != "*" || *mon != "*" {
        return None;
    }
    if let (Some(m), Some(h)) = (m, h) {
        let at = format!("{h:02}:{m:02}");
        return match *dow {
            "*" => Some(fill(tr("Every day at {}"), &[&at])),
            "1-5" => Some(fill(tr("Weekdays at {}"), &[&at])),
            "0,6" | "6,0" => Some(fill(tr("Weekends at {}"), &[&at])),
            d => d.parse::<u8>().ok().filter(|d| *d <= 6).map(|d| fill(tr("Every {} at {}"), &[weekday_long(d), &at])),
        };
    }
    match (*min, *hour, *dow) {
        ("*", "*", "*") => Some(tr("Every minute").to_string()),
        (mm, "*", "*") if mm.starts_with("*/") => mm[2..].parse::<u32>().ok().map(|n| fill(tr("Every {} minutes"), &[&n.to_string()])),
        ("0", hh, "*") if hh.starts_with("*/") => hh[2..].parse::<u32>().ok().map(|n| fill(tr("Every {} hours"), &[&n.to_string()])),
        _ => None,
    }
}

/// El cron equivalente que se enseña debajo (diaria y semanal también lo tienen); None para intervalo y una vez.
pub fn cron_of(schedule: &RoutineSchedule) -> Option<String> {
    match schedule {
        RoutineSchedule::Daily { hour, minute } => Some(format!("{minute} {hour} * * *")),
        RoutineSchedule::Weekly { day_of_week, hour, minute } => Some(format!("{minute} {hour} * * {day_of_week}")),
        RoutineSchedule::Cron { expr } => Some(expr.trim().to_string()),
        _ => None,
    }
}

/// Estado que merece pastilla. Activa y sin novedad no la lleva: el interruptor ya lo dice.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CardState {
    Running,
    Paused,
    Failing,
    Overdue,
    Done,
}

pub(crate) const OVERDUE_MS: i64 = 15 * 60_000;

pub fn card_state(r: &Routine, now: i64) -> Option<CardState> {
    if r.last_status == Some(RoutineRunStatus::Running) {
        return Some(CardState::Running);
    }
    if !r.enabled {
        return Some(CardState::Paused);
    }
    if r.failure_streak >= 2 {
        return Some(CardState::Failing);
    }
    if matches!(r.schedule, RoutineSchedule::Once { .. }) && r.next_run_at.is_none() && r.last_run_at.is_some() {
        return Some(CardState::Done);
    }
    r.next_run_at.filter(|n| now - n > OVERDUE_MS).map(|_| CardState::Overdue)
}

pub fn card_state_label(s: CardState) -> &'static str {
    match s {
        CardState::Running => tr("Running"),
        CardState::Paused => tr("Paused"),
        CardState::Failing => tr("Failing"),
        CardState::Overdue => tr("Overdue"),
        CardState::Done => tr("Done"),
    }
}

pub fn run_status_label(status: RoutineRunStatus) -> &'static str {
    match status {
        RoutineRunStatus::Running => tr("Running"),
        RoutineRunStatus::Success => tr("Succeeded"),
        RoutineRunStatus::Error => tr("Failed"),
        RoutineRunStatus::Interrupted => tr("Interrupted"),
        RoutineRunStatus::Missed => tr("Missed"),
    }
}

pub fn missed_label(m: RoutineMissedRuns) -> &'static str {
    match m {
        RoutineMissedRuns::RunOnce => tr("Missed runs: run once on wake"),
        RoutineMissedRuns::Skip => tr("Missed runs: skip"),
    }
}

pub fn notify_label(n: RoutineNotify) -> &'static str {
    match n {
        RoutineNotify::Always => tr("Result: always notify"),
        RoutineNotify::OnFailure => tr("Result: notify on failure"),
        RoutineNotify::Never => tr("Result: no notification"),
    }
}

/// «Last run 14 h ago · 42 s · "2 minor bumps"», o «Never run yet».
pub fn last_run_line(r: &Routine, now: i64) -> String {
    let Some(at) = r.last_run_at else { return tr("Never run yet").to_string() };
    let mut parts = vec![fill(tr("Last run {}"), &[&ago_phrase(at, now)])];
    if let Some(ms) = r.last_duration_ms {
        parts.push(if ms < 60_000 { format!("{} s", (ms / 1_000).max(1)) } else { duration_short(ms / 60_000) });
    }
    if let Some(s) = r.last_summary.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let first = s.lines().next().unwrap_or(s);
        let short: String = first.chars().take(90).collect();
        parts.push(format!("\"{short}{}\"", if first.chars().count() > 90 { "…" } else { "" }));
    }
    parts.join(" · ")
}
