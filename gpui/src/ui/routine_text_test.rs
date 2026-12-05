use crate::protocol::routine::{Routine, RoutineRunStatus, RoutineSchedule};
use crate::ui::routine_text::{card_state, cron_of, describe_schedule, last_run_line, CardState};
use crate::ui::routine_time::{format_local_datetime, next_run_label_with, parse_local_datetime, LocalClock};

fn routine(extra: serde_json::Value) -> Routine {
    let mut base = serde_json::json!({
        "id": "r", "name": "R", "personaId": "kai", "prompt": "p",
        "schedule": {"kind": "daily", "hour": 9, "minute": 0}, "enabled": true, "createdAt": 1, "updatedAt": 1
    });
    for (k, v) in extra.as_object().unwrap() {
        base[k] = v.clone();
    }
    serde_json::from_value(base).unwrap()
}

#[test]
fn describe_schedule_in_plain_words() {
    let cron = |e: &str| RoutineSchedule::Cron { expr: e.into() };
    assert_eq!(describe_schedule(&RoutineSchedule::Daily { hour: 9, minute: 5 }), "Every day at 09:05");
    assert_eq!(describe_schedule(&RoutineSchedule::Weekly { day_of_week: 5, hour: 17, minute: 30 }), "Every Friday at 17:30");
    assert_eq!(describe_schedule(&RoutineSchedule::Interval { every_minutes: 60 }), "Every hour");
    assert_eq!(describe_schedule(&RoutineSchedule::Interval { every_minutes: 120 }), "Every 2 hours");
    assert_eq!(describe_schedule(&RoutineSchedule::Interval { every_minutes: 45 }), "Every 45 minutes");
    assert_eq!(describe_schedule(&cron("0 9 * * 1-5")), "Weekdays at 09:00");
    assert_eq!(describe_schedule(&cron("30 10 * * 0,6")), "Weekends at 10:30");
    assert_eq!(describe_schedule(&cron("0 8 * * 1")), "Every Monday at 08:00");
    assert_eq!(describe_schedule(&cron("*/15 * * * *")), "Every 15 minutes");
    assert_eq!(describe_schedule(&cron("0 */3 * * *")), "Every 3 hours");
    assert_eq!(describe_schedule(&cron("0 9 1 * *")), "Custom schedule");
    assert_eq!(cron_of(&RoutineSchedule::Weekly { day_of_week: 5, hour: 17, minute: 30 }).as_deref(), Some("30 17 * * 5"));
    assert_eq!(cron_of(&RoutineSchedule::Interval { every_minutes: 5 }), None);
}

#[test]
fn card_state_only_when_it_needs_attention() {
    let now = 10_000_000;
    assert_eq!(card_state(&routine(serde_json::json!({"nextRunAt": now + 60_000})), now), None, "active: no pill");
    assert_eq!(card_state(&routine(serde_json::json!({"enabled": false})), now), Some(CardState::Paused));
    assert_eq!(card_state(&routine(serde_json::json!({"lastStatus": "running"})), now), Some(CardState::Running));
    assert_eq!(card_state(&routine(serde_json::json!({"failureStreak": 2})), now), Some(CardState::Failing));
    assert_eq!(card_state(&routine(serde_json::json!({"nextRunAt": now - 20 * 60_000})), now), Some(CardState::Overdue));
    assert_eq!(card_state(&routine(serde_json::json!({"nextRunAt": now - 5 * 60_000})), now), None, "a few minutes late is not overdue");
    let done = routine(serde_json::json!({"schedule": {"kind": "once", "at": 5}, "lastRunAt": 6}));
    assert_eq!(card_state(&done, now), Some(CardState::Done));
}

#[test]
fn last_run_line_with_age_duration_and_summary() {
    let now = 50 * 3_600_000;
    assert_eq!(last_run_line(&routine(serde_json::json!({})), now), "Never run yet");
    let r = routine(serde_json::json!({"lastRunAt": now - 14 * 3_600_000, "lastDurationMs": 42_000, "lastSummary": "2 minor bumps\nnothing risky"}));
    assert_eq!(last_run_line(&r, now), "Last run 14 h ago · 42 s · \"2 minor bumps\"");
    assert_eq!(routine(serde_json::json!({"recent": ["success", "missed"]})).recent, vec![RoutineRunStatus::Success, RoutineRunStatus::Missed]);
}

#[test]
fn next_run_label_and_local_datetime() {
    let utc = |ms: i64| {
        let secs = ms.div_euclid(1_000);
        let day_index = secs.div_euclid(86_400);
        let rem = secs.rem_euclid(86_400);
        LocalClock { day_index, wday: (day_index + 4).rem_euclid(7) as u8, hour: (rem / 3_600) as u8, minute: ((rem % 3_600) / 60) as u8 }
    };
    let now = 20_788 * 86_400_000 + 12 * 3_600_000; // martes 1 dic 2026, 12:00 UTC
    assert_eq!(next_run_label_with(None, now, utc), "No next run");
    assert_eq!(next_run_label_with(Some(now + 30_000), now, utc), "Next run soon");
    assert_eq!(next_run_label_with(Some(now + 2 * 3_600_000), now, utc), "Next in 2 h");
    assert_eq!(next_run_label_with(Some(20_789 * 86_400_000 + 17 * 3_600_000 + 30 * 60_000), now, utc), "Next tomorrow at 17:30");
    assert_eq!(next_run_label_with(Some(20_791 * 86_400_000 + 17 * 3_600_000 + 30 * 60_000), now, utc), "Next Fri at 17:30");
    assert_eq!(next_run_label_with(Some(now - 3 * 3_600_000), now, utc), "Overdue since 09:00");
    assert_eq!(next_run_label_with(Some(now - 10 * 60_000), now, utc), "Next run soon");

    let at = parse_local_datetime("2026-12-04 10:00").unwrap();
    assert_eq!(format_local_datetime(at), "2026-12-04 10:00");
    assert_eq!(parse_local_datetime("2026-13-04 10:00"), None);
    assert_eq!(parse_local_datetime("mañana"), None);
}
