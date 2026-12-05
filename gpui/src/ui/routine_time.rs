//! Reloj local para las rutinas: de epoch a día/hora de esta máquina y de vuelta, y la etiqueta «next …».

use crate::i18n::{fill, tr};
use crate::ui::routine_text::{month_name, weekday_name};
use crate::ui::sidebar_state::duration_short;

#[derive(Debug, Clone, Copy)]
pub(crate) struct LocalClock {
    pub day_index: i64,
    pub wday: u8,
    pub hour: u8,
    pub minute: u8,
}

/// Fecha local completa (para «Once on Dec 4 at 10:00» y el editor).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct LocalDate {
    pub year: i32,
    pub month: u8,
    pub day: u8,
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

#[cfg(unix)]
fn local_tm(epoch_ms: i64) -> Option<libc::tm> {
    let mut tm = std::mem::MaybeUninit::<libc::tm>::zeroed();
    let t = epoch_ms.div_euclid(1_000) as libc::time_t;
    // SAFETY: `localtime_r` escribe en nuestro `tm` de la pila y es seguro entre hilos.
    let ok = !unsafe { libc::localtime_r(&t, tm.as_mut_ptr()) }.is_null();
    ok.then(|| unsafe { tm.assume_init() })
}

pub(crate) fn local_clock(epoch_ms: i64) -> LocalClock {
    #[cfg(unix)]
    if let Some(tm) = local_tm(epoch_ms) {
        return LocalClock {
            day_index: days_from_civil(i64::from(tm.tm_year) + 1900, i64::from(tm.tm_mon) + 1, i64::from(tm.tm_mday)),
            wday: tm.tm_wday.clamp(0, 6) as u8,
            hour: tm.tm_hour.clamp(0, 23) as u8,
            minute: tm.tm_min.clamp(0, 59) as u8,
        };
    }
    let secs = epoch_ms.div_euclid(1_000);
    let day_index = secs.div_euclid(86_400);
    let rem = secs.rem_euclid(86_400);
    LocalClock { day_index, wday: (day_index + 4).rem_euclid(7) as u8, hour: (rem / 3_600) as u8, minute: ((rem % 3_600) / 60) as u8 }
}

pub(crate) fn local_date(epoch_ms: i64) -> LocalDate {
    #[cfg(unix)]
    if let Some(tm) = local_tm(epoch_ms) {
        return LocalDate {
            year: tm.tm_year + 1900,
            month: (tm.tm_mon + 1).clamp(1, 12) as u8,
            day: tm.tm_mday.clamp(1, 31) as u8,
            hour: tm.tm_hour.clamp(0, 23) as u8,
            minute: tm.tm_min.clamp(0, 59) as u8,
        };
    }
    LocalDate { year: 1970, month: 1, day: 1, hour: 0, minute: 0 }
}

/// «2026-12-04 10:00» en hora local → epoch ms. None si no se entiende.
pub(crate) fn parse_local_datetime(raw: &str) -> Option<i64> {
    let (date, time) = raw.trim().split_once(' ')?;
    let mut d = date.split('-').map(|p| p.parse::<i32>().ok());
    let (year, month, day) = (d.next()??, d.next()??, d.next()??);
    let (h, m) = time.trim().split_once(':')?;
    let (hour, minute) = (h.parse::<i32>().ok()?, m.parse::<i32>().ok()?);
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) || !(0..=23).contains(&hour) || !(0..=59).contains(&minute) {
        return None;
    }
    #[cfg(unix)]
    {
        let mut tm: libc::tm = unsafe { std::mem::zeroed() };
        tm.tm_year = year - 1900;
        tm.tm_mon = month - 1;
        tm.tm_mday = day;
        tm.tm_hour = hour;
        tm.tm_min = minute;
        tm.tm_isdst = -1;
        // SAFETY: `mktime` solo lee y normaliza nuestro `tm`.
        let t = unsafe { libc::mktime(&mut tm) };
        return (t != -1).then_some(t as i64 * 1_000);
    }
    #[allow(unreachable_code)]
    Some((days_from_civil(year.into(), month.into(), day.into()) * 86_400 + i64::from(hour) * 3_600 + i64::from(minute) * 60) * 1_000)
}

/// «2026-12-04 10:00», la forma que acepta el editor.
pub(crate) fn format_local_datetime(epoch_ms: i64) -> String {
    let d = local_date(epoch_ms);
    format!("{:04}-{:02}-{:02} {:02}:{:02}", d.year, d.month, d.day, d.hour, d.minute)
}

/// «Dec 4 at 10:00».
pub(crate) fn format_local_day(epoch_ms: i64) -> String {
    let d = local_date(epoch_ms);
    fill(tr("{} at {}"), &[&format!("{} {}", month_name(d.month), d.day), &format!("{:02}:{:02}", d.hour, d.minute)])
}

pub(crate) fn next_run_label_with(next_run_at: Option<i64>, now: i64, clock: impl Fn(i64) -> LocalClock) -> String {
    let Some(ts) = next_run_at else {
        return tr("No next run").to_string();
    };
    if now - ts > crate::ui::routine_text::OVERDUE_MS {
        let c = clock(ts);
        return fill(tr("Overdue since {}"), &[&format!("{:02}:{:02}", c.hour, c.minute)]);
    }
    let diff_min = (ts - now) / 60_000;
    if diff_min <= 0 {
        return tr("Next run soon").to_string();
    }
    let now_c = clock(now);
    let target_c = clock(ts);
    let day_diff = target_c.day_index - now_c.day_index;
    let hm = format!("{:02}:{:02}", target_c.hour, target_c.minute);
    if diff_min < 6 * 60 || day_diff == 0 {
        fill(tr("Next in {}"), &[&duration_short(diff_min)])
    } else if day_diff == 1 {
        fill(tr("Next tomorrow at {}"), &[&hm])
    } else if (2..=6).contains(&day_diff) {
        fill(tr("Next {} at {}"), &[weekday_name(target_c.wday), &hm])
    } else {
        fill(tr("Next in {}"), &[&duration_short(diff_min)])
    }
}

/// «Next in 2 h», «Next tomorrow at 17:30», «Next Fri at 17:30», «Overdue since 09:00» o «No next run».
pub fn next_run_label(next_run_at: Option<i64>, now: i64) -> String {
    next_run_label_with(next_run_at, now, local_clock)
}
