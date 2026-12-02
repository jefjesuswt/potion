package dev.potion.ui.routines

import dev.potion.shared.protocol.Routine
import dev.potion.shared.protocol.RoutineMissedRuns
import dev.potion.shared.protocol.RoutineNotify
import dev.potion.shared.protocol.RoutineRunStatus
import dev.potion.shared.protocol.RoutineSchedule
import dev.potion.ui.components.Tone

// Textos de una rutina, sin interfaz (docs/features/rutinas.md): el horario en palabras y su cron, el estado de
// la tarjeta, la próxima corrida y la última. Mismas frases que GPUI (`gpui/src/ui/routine_text.rs`).

internal val WeekDays = listOf("Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat")
private val WeekDaysLong = listOf("Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday")
private val Months = listOf("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")

/** Nombre corto del día (0 = Sun … 6 = Sat, misma convención que cron y `Date.getDay()` en el hub). */
internal fun weekDayName(dayOfWeek: Int): String = WeekDays.getOrElse(dayOfWeek) { dayOfWeek.toString() }

private fun hm(h: Int, m: Int) = "${pad2(h)}:${pad2(m)}"
internal fun pad2(n: Int): String = n.toString().padStart(2, '0')

/** «Dec 4 at 10:00» en la hora del dispositivo. */
internal fun formatLocalDay(epochMs: Long, clock: (Long) -> LocalStamp = ::localStamp): String {
    val d = clock(epochMs)
    return "${Months[d.month - 1]} ${d.day} at ${hm(d.hour, d.minute)}"
}

/** «2026-12-04 10:00», la forma que acepta el editor para «Once». */
internal fun formatLocalDateTime(epochMs: Long, clock: (Long) -> LocalStamp = ::localStamp): String {
    val d = clock(epochMs)
    return "${d.year}-${pad2(d.month)}-${pad2(d.day)} ${hm(d.hour, d.minute)}"
}

/** «2026-12-04 10:00» → epoch ms en hora local; null si no se entiende. */
internal fun parseLocalDateTime(raw: String): Long? {
    val m = Regex("""^\s*(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{2})\s*$""").find(raw) ?: return null
    val (y, mo, d, h, mi) = m.destructured
    if (h.toInt() > 23 || mi.toInt() > 59) return null
    return localEpochMs(y.toInt(), mo.toInt(), d.toInt(), h.toInt(), mi.toInt())
}

/** El horario en palabras: «Every day at 09:00», «Every Friday at 17:30», «Every 2 hours», «Weekdays at 09:00». */
fun describeSchedule(schedule: RoutineSchedule, clock: (Long) -> LocalStamp = ::localStamp): String = when (schedule) {
    is RoutineSchedule.Daily -> "Every day at ${hm(schedule.hour, schedule.minute)}"
    is RoutineSchedule.Weekly -> "Every ${WeekDaysLong.getOrElse(schedule.dayOfWeek) { "?" }} at ${hm(schedule.hour, schedule.minute)}"
    is RoutineSchedule.Interval -> everyMinutes(schedule.everyMinutes)
    is RoutineSchedule.Cron -> describeCron(schedule.expr) ?: "Custom schedule"
    is RoutineSchedule.Once -> "Once on ${formatLocalDay(schedule.at, clock)}"
}

private fun everyMinutes(m: Int): String = when {
    m == 1 -> "Every minute"
    m == 60 -> "Every hour"
    m % 60 == 0 -> "Every ${m / 60} hours"
    else -> "Every $m minutes"
}

/** Los crones más comunes en palabras; el resto, null («Custom schedule»). */
private fun describeCron(expr: String): String? {
    val f = expr.trim().split(Regex("\\s+"))
    if (f.size != 5) return null
    val (min, hour, dom, mon, dow) = f
    if (dom != "*" || mon != "*") return null
    val m = min.toIntOrNull()
    val h = hour.toIntOrNull()
    if (m != null && h != null) {
        val at = hm(h, m)
        return when (dow) {
            "*" -> "Every day at $at"
            "1-5" -> "Weekdays at $at"
            "0,6", "6,0" -> "Weekends at $at"
            else -> dow.toIntOrNull()?.takeIf { it in 0..6 }?.let { "Every ${WeekDaysLong[it]} at $at" }
        }
    }
    if (dow != "*") return null
    return when {
        min == "*" && hour == "*" -> "Every minute"
        min.startsWith("*/") && hour == "*" -> min.drop(2).toIntOrNull()?.let { everyMinutes(it) }
        min == "0" && hour.startsWith("*/") -> hour.drop(2).toIntOrNull()?.let { "Every $it hours" }
        else -> null
    }
}

/** El cron equivalente que se enseña debajo; null para intervalo y una vez. */
fun cronOf(schedule: RoutineSchedule): String? = when (schedule) {
    is RoutineSchedule.Daily -> "${schedule.minute} ${schedule.hour} * * *"
    is RoutineSchedule.Weekly -> "${schedule.minute} ${schedule.hour} * * ${schedule.dayOfWeek}"
    is RoutineSchedule.Cron -> schedule.expr.trim()
    else -> null
}

/** Estado que merece pastilla. Activa y sin novedad no la lleva: el interruptor ya lo dice. */
enum class CardState(val label: String, val tone: Tone) {
    Running("Running", Tone.Info),
    Paused("Paused", Tone.Neutral),
    Failing("Failing", Tone.Err),
    Overdue("Overdue", Tone.Warn),
    Done("Done", Tone.Neutral),
}

private const val OVERDUE_MS = 15 * 60_000L

fun cardState(r: Routine, now: Long): CardState? = when {
    r.lastStatus == RoutineRunStatus.Running -> CardState.Running
    !r.enabled -> CardState.Paused
    r.failureStreak >= 2 -> CardState.Failing
    r.schedule is RoutineSchedule.Once && r.nextRunAt == null && r.lastRunAt != null -> CardState.Done
    r.nextRunAt?.let { now - it > OVERDUE_MS } == true -> CardState.Overdue
    else -> null
}

fun runStatusLabel(status: RoutineRunStatus): String = when (status) {
    RoutineRunStatus.Running -> "Running"
    RoutineRunStatus.Success -> "Succeeded"
    RoutineRunStatus.Error -> "Failed"
    RoutineRunStatus.Interrupted -> "Interrupted"
    RoutineRunStatus.Missed -> "Missed"
}

fun runStatusTone(status: RoutineRunStatus): Tone = when (status) {
    RoutineRunStatus.Running -> Tone.Info
    RoutineRunStatus.Success -> Tone.Ok
    RoutineRunStatus.Error -> Tone.Err
    RoutineRunStatus.Interrupted, RoutineRunStatus.Missed -> Tone.Neutral
}

fun missedLabel(m: RoutineMissedRuns): String = when (m) {
    RoutineMissedRuns.RunOnce -> "Missed runs: run once on wake"
    RoutineMissedRuns.Skip -> "Missed runs: skip"
}

fun notifyLabel(n: RoutineNotify): String = when (n) {
    RoutineNotify.Always -> "Result: always notify"
    RoutineNotify.OnFailure -> "Result: notify on failure"
    RoutineNotify.Never -> "Result: no notification"
}

/** «5 min», «3 h», «2 d». */
internal fun durationShort(mins: Long): String = when {
    mins <= 0 -> "now"
    mins < 60 -> "$mins min"
    mins < 60 * 24 -> "${mins / 60} h"
    else -> "${mins / (60 * 24)} d"
}

internal fun runDuration(ms: Long): String = if (ms < 60_000) "${(ms / 1_000).coerceAtLeast(1)} s" else durationShort(ms / 60_000)

/** «Next in 2 h», «Next tomorrow at 17:30», «Next Fri at 17:30», «Overdue since 09:00» o «No next run». */
fun nextRunLabel(nextRunAt: Long?, now: Long, clock: (Long) -> LocalStamp = ::localStamp): String {
    val ts = nextRunAt ?: return "No next run"
    val diffMin = (ts - now) / 60_000
    if (now - ts > OVERDUE_MS) return clock(ts).let { "Overdue since ${hm(it.hour, it.minute)}" }
    if (diffMin <= 0) return "Next run soon"
    val a = clock(now)
    val b = clock(ts)
    val days = b.epochDay - a.epochDay
    val at = hm(b.hour, b.minute)
    return when {
        diffMin < 6 * 60 || days == 0L -> "Next in ${durationShort(diffMin)}"
        days == 1L -> "Next tomorrow at $at"
        days in 2..6 -> "Next ${weekDayName(b.weekday)} at $at"
        else -> "Next in ${durationShort(diffMin)}"
    }
}

/** «Last run 14 h ago · 42 s · "2 minor bumps"», o «Never run yet». */
fun lastRunLine(r: Routine, now: Long): String {
    val at = r.lastRunAt ?: return "Never run yet"
    val parts = mutableListOf("Last run ${dev.potion.ui.board.ago(at, now)}")
    r.lastDurationMs?.let { parts += runDuration(it) }
    r.lastSummary?.trim()?.lineSequence()?.firstOrNull()?.takeIf { it.isNotEmpty() }?.let { first ->
        parts += "\"${if (first.length > 90) first.take(90) + "…" else first}\""
    }
    return parts.joinToString(" · ")
}
