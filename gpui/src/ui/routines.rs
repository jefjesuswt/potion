use crate::i18n::{fill, tr};
use crate::protocol::routine::{Routine, RoutineRunStatus, RoutineSchedule};
use crate::state::app_state::AppState;
use crate::theme::theme_colors;
use crate::ui::phase4_inputs::Phase4Inputs;
use crate::ui::kit::{card, empty_state, page, page_header, page_scroll, pill_button, PillVariant};
use crate::ui::routines_editor::routine_editor;
use crate::ui::routines_runs::runs_section;
use crate::ui::sidebar_state::duration_short;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::label::Label;
use gpui_kit::component::switch::Switch;
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement, SharedString,
    StatefulInteractiveElement, Styled, Window,
};

pub trait RoutinesHost: Sized + 'static {
    fn routine_inputs(&self) -> &Phase4Inputs;
    fn on_new_routine(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_edit_routine(&mut self, routine_id: String, window: &mut Window, cx: &mut Context<Self>);
    fn on_toggle_routine(&mut self, routine_id: String, enabled: bool, cx: &mut Context<Self>);
    fn on_run_routine(&mut self, routine_id: String, cx: &mut Context<Self>);
    fn on_toggle_routine_runs(&mut self, routine_id: String, cx: &mut Context<Self>);
    fn on_save_routine(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_close_routine_editor(&mut self, cx: &mut Context<Self>);
    fn on_delete_routine(&mut self, routine_id: String, cx: &mut Context<Self>);
    fn on_schedule_daily(&mut self, cx: &mut Context<Self>);
    fn on_schedule_weekly(&mut self, cx: &mut Context<Self>);
    fn on_schedule_interval(&mut self, cx: &mut Context<Self>);
    fn on_toggle_routine_editor_enabled(&mut self, checked: bool, cx: &mut Context<Self>);
}

pub const ROUTINES_EMPTY_TITLE: &str = "No routines yet";

/// Short weekday name using the hub's JS `Date.getDay()` convention (`0 = Sun .. 6 = Sat`).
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

pub fn schedule_label(schedule: &RoutineSchedule) -> String {
    match schedule {
        RoutineSchedule::Daily { hour, minute } => format!("{} {hour:02}:{minute:02}", tr("daily")),
        RoutineSchedule::Weekly {
            day_of_week,
            hour,
            minute,
        } => format!("{} {} {hour:02}:{minute:02}", tr("weekly"), weekday_name(*day_of_week)),
        RoutineSchedule::Interval { every_minutes } => format!("{} {every_minutes}m", tr("interval")),
    }
}

#[derive(Debug, Clone, Copy)]
pub(crate) struct LocalClock {
    pub day_index: i64,
    pub wday: u8,
    pub hour: u8,
    pub minute: u8,
}

fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let y = year - i64::from(month <= 2);
    let era = y.div_euclid(400);
    let yoe = y.rem_euclid(400);
    let m = month + if month > 2 { -3 } else { 9 };
    let doy = (153 * m + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

fn local_clock(epoch_ms: i64) -> LocalClock {
    let secs = epoch_ms.div_euclid(1_000);
    #[cfg(unix)]
    {
        let mut tm = std::mem::MaybeUninit::<libc::tm>::zeroed();
        let t = secs as libc::time_t;
        // SAFETY: `localtime_r` writes into our stack-allocated `tm` buffer and is thread-safe.
        if !unsafe { libc::localtime_r(&t, tm.as_mut_ptr()) }.is_null() {
            let tm = unsafe { tm.assume_init() };
            return LocalClock {
                day_index: days_from_civil(i64::from(tm.tm_year) + 1900, i64::from(tm.tm_mon) + 1, i64::from(tm.tm_mday)),
                wday: tm.tm_wday.clamp(0, 6) as u8,
                hour: tm.tm_hour.clamp(0, 23) as u8,
                minute: tm.tm_min.clamp(0, 59) as u8,
            };
        }
    }
    let day_index = secs.div_euclid(86_400);
    let rem = secs.rem_euclid(86_400);
    LocalClock {
        day_index,
        wday: (day_index + 4).rem_euclid(7) as u8,
        hour: (rem / 3_600) as u8,
        minute: ((rem % 3_600) / 60) as u8,
    }
}

pub(crate) fn next_run_label_with(
    next_run_at: Option<i64>,
    now: i64,
    clock: impl Fn(i64) -> LocalClock,
) -> String {
    let Some(ts) = next_run_at else {
        return fill(tr("next {}"), &["—"]);
    };
    let diff_min = (ts - now) / 60_000;
    if diff_min <= 0 {
        return fill(tr("next {}"), &[tr("soon")]);
    }
    let now_c = clock(now);
    let target_c = clock(ts);
    let day_diff = target_c.day_index - now_c.day_index;
    let when = if diff_min < 60 || day_diff == 0 || diff_min < 6 * 60 {
        fill(tr("in {}"), &[&duration_short(diff_min)])
    } else if day_diff == 1 {
        let hm = format!("{:02}:{:02}", target_c.hour, target_c.minute);
        fill(tr("tomorrow {}"), &[&hm])
    } else if (2..=6).contains(&day_diff) {
        format!("{} {:02}:{:02}", weekday_name(target_c.wday), target_c.hour, target_c.minute)
    } else {
        fill(tr("in {}"), &[&duration_short(diff_min)])
    };
    fill(tr("next {}"), &[&when])
}

/// Human-readable relative next-run label ("next in 2 h", "next tomorrow 17:30", "next Fri 17:30").
pub fn next_run_label(next_run_at: Option<i64>, now: i64) -> String {
    next_run_label_with(next_run_at, now, local_clock)
}

pub fn run_status_label(status: RoutineRunStatus) -> &'static str {
    match status {
        RoutineRunStatus::Running => "running",
        RoutineRunStatus::Success => "success",
        RoutineRunStatus::Error => "error",
        RoutineRunStatus::Interrupted => "interrupted",
    }
}

pub fn render_routines_area<V: RoutinesHost>(
    host: &V,
    state: &AppState,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let phase = &state.phase4;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as i64);

    let mut rows = Vec::with_capacity(phase.routines.len());
    for routine in &phase.routines {
        rows.push(routine_row(host, routine, state, now, cx));
    }

    let list: gpui_kit::AnyElement = if phase.routines.is_empty() {
        empty_state(
            "routines_empty",
            Some(tr(ROUTINES_EMPTY_TITLE)),
            tr("A routine starts a session with a persona on a schedule: every day, every week or every few minutes. Create the first one with New routine."),
            c,
        )
        .into_any_element()
    } else {
        div()
            .id("routines_list")
            .flex()
            .flex_col()
            .gap(px(8.0))
            .children(rows)
            .into_any_element()
    };

    let runs = phase
        .selected_routine_runs
        .as_ref()
        .and_then(|id| phase.routine_runs.get(id).map(|runs| (id, runs)))
        .map(|(id, runs)| runs_section(id, runs, state, now));

    page(c)
        .child(
            page_header(tr("Routines"), None, c).child(
                pill_button("routine_new", tr("New routine"), PillVariant::Primary)
                    .px(px(16.0))
                    .on_click(cx.listener(|view, _, window, cx| view.on_new_routine(window, cx))),
            ),
        )
        .children(
            phase
                .routines_error
                .as_ref()
                .map(|error| Label::new(error.clone()).id("routines_error").text_color(c.err)),
        )
        .child(
            page_scroll("routines_scroll")
                .px(px(32.0))
                .pb(px(16.0))
                .gap(px(10.0))
                .child(list)
                .children(runs),
        )
        .children(
            phase
                .editing_routine
                .as_ref()
                .map(|_| routine_editor(host, state, cx)),
        )
}

fn routine_row<V: RoutinesHost>(
    _host: &V,
    routine: &Routine,
    state: &AppState,
    now: i64,
    cx: &mut Context<V>,
) -> impl IntoElement + use<V> {
    let c = theme_colors(state.dark_mode);
    let id = routine.id.clone();
    let toggle_id = routine.id.clone();
    let run_id = routine.id.clone();
    let runs_id = routine.id.clone();
    let weak = cx.entity().downgrade();
    let persona = state
        .personas
        .iter()
        .find(|p| p.id == routine.persona_id)
        .map(|p| p.name.clone())
        .unwrap_or_else(|| routine.persona_id.clone());
    let paused = !routine.enabled;

    card(c.surface2, 10.0, 10.0, true, c)
        .id(SharedString::from(format!("routine_item_{}", routine.id)))
        .gap(px(5.0))
        .cursor_pointer()
        .on_click(cx.listener(move |view, _, window, cx| {
            view.on_edit_routine(id.clone(), window, cx);
        }))
        .child(
            div()
                .flex()
                .items_center()
                .justify_between()
                .child(Label::new(routine.name.clone()).font_weight(FontWeight::MEDIUM))
                .child(
                    Switch::new(SharedString::from(format!(
                        "routine_toggle_{}",
                        toggle_id
                    )))
                    .checked(routine.enabled)
                    .on_change(move |checked, _, cx| {
                        let _ = weak.update(cx, |view, cx| {
                            view.on_toggle_routine(toggle_id.clone(), *checked, cx);
                        });
                    }),
                ),
        )
        .child(Label::new(format!("{persona} · {}", schedule_label(&routine.schedule))))
        .child(if paused {
            Label::new(tr("Paused")).text_color(c.warn)
        } else {
            Label::new(next_run_label(routine.next_run_at, now))
        })
        .child(
            div()
                .flex()
                .items_center()
                .gap(px(6.0))
                .child(
                    Button::new(SharedString::from(format!("routine_run_{run_id}"))).label(tr("Run"))
                        .on_click(cx.listener(move |view, _, _, cx| {
                            view.on_run_routine(run_id.clone(), cx);
                        })),
                )
                .child(
                    Button::new(SharedString::from(format!("routine_runs_toggle_{runs_id}"))).ghost().label(tr("History"))
                    .on_click(cx.listener(move |view, _, _, cx| {
                        view.on_toggle_routine_runs(runs_id.clone(), cx);
                    })),
                ),
        )
}


