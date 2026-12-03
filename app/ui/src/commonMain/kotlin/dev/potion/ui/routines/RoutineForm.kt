package dev.potion.ui.routines

import dev.potion.shared.protocol.RoutineAccess
import dev.potion.shared.protocol.RoutineDraft
import dev.potion.shared.protocol.RoutineMissedRuns
import dev.potion.shared.protocol.RoutineNotify
import dev.potion.shared.protocol.RoutineSchedule

internal enum class ScheduleKind(val label: String, val tag: String) {
    Daily("Daily", "routine_kind_daily"),
    Weekly("Weekly", "routine_kind_weekly"),
    Interval("Interval", "routine_kind_interval"),
    Cron("Cron", "routine_kind_cron"),
    Once("Once", "routine_kind_once");

    companion object {
        fun of(s: RoutineSchedule): ScheduleKind = when (s) {
            is RoutineSchedule.Daily -> Daily
            is RoutineSchedule.Weekly -> Weekly
            is RoutineSchedule.Interval -> Interval
            is RoutineSchedule.Cron -> Cron
            is RoutineSchedule.Once -> Once
        }
    }
}

internal const val DEFAULT_CRON = "0 9 * * 1-5"

/** Lo que hay escrito en el editor; [build] lo valida y lo convierte en el borrador que se guarda. */
internal data class RoutineFields(
    val id: String?,
    val name: String,
    val personaId: String,
    val projectDir: String,
    val prompt: String,
    val kind: ScheduleKind,
    val dayOfWeek: Int,
    val hour: String,
    val minute: String,
    val every: String,
    val cron: String,
    val once: String,
    val timezone: String,
    val access: RoutineAccess,
    val missedRuns: RoutineMissedRuns,
    val notify: RoutineNotify,
    /** No se edita aquí: una rutina nueva nace activa y se pausa desde su tarjeta. */
    val enabled: Boolean,
) {
    /** El horario tal como va, para la descripción en vivo; con valores por defecto donde falte algo. */
    fun preview(now: Long): RoutineSchedule {
        val h = hour.trim().toIntOrNull()?.coerceIn(0, 23) ?: 9
        val m = minute.trim().toIntOrNull()?.coerceIn(0, 59) ?: 0
        return when (kind) {
            ScheduleKind.Daily -> RoutineSchedule.Daily(h, m)
            ScheduleKind.Weekly -> RoutineSchedule.Weekly(dayOfWeek.coerceIn(0, 6), h, m)
            ScheduleKind.Interval -> RoutineSchedule.Interval(every.trim().toIntOrNull()?.coerceIn(1, 10_080) ?: 60)
            ScheduleKind.Cron -> RoutineSchedule.Cron(cron.trim().ifEmpty { DEFAULT_CRON })
            ScheduleKind.Once -> RoutineSchedule.Once(parseLocalDateTime(once) ?: (now + 3_600_000))
        }
    }

    /** Añade un comando a la lista (sin repetirlo). */
    fun withCommand(raw: String): RoutineFields {
        val cmd = raw.trim()
        if (cmd.isEmpty() || cmd in access.commands) return this
        return copy(access = access.copy(commands = access.commands + cmd))
    }

    fun withoutCommand(index: Int): RoutineFields =
        copy(access = access.copy(commands = access.commands.filterIndexed { i, _ -> i != index }))

    /** El borrador para `routine.save`, o el primer error en palabras. El cron y la zona los valida el hub. */
    fun build(): Result<RoutineDraft> {
        fun bad(msg: String) = Result.failure<RoutineDraft>(IllegalArgumentException(msg))
        val cleanName = name.trim()
        if (cleanName.isEmpty()) return bad("The routine needs a name.")
        if (personaId.isBlank()) return bad("Pick a persona for the routine.")
        if (prompt.isBlank()) return bad("Say what the routine should do.")
        val h = hour.trim().toIntOrNull()?.takeIf { it in 0..23 }
        val m = minute.trim().toIntOrNull()?.takeIf { it in 0..59 }
        val schedule = when (kind) {
            ScheduleKind.Daily, ScheduleKind.Weekly -> {
                if (h == null) return bad("Check the schedule: hour 0–23")
                if (m == null) return bad("Check the schedule: minute 0–59")
                if (kind == ScheduleKind.Daily) RoutineSchedule.Daily(h, m) else RoutineSchedule.Weekly(dayOfWeek.coerceIn(0, 6), h, m)
            }
            ScheduleKind.Interval -> RoutineSchedule.Interval(
                every.trim().toIntOrNull()?.takeIf { it in 1..10_080 } ?: return bad("Check the schedule: minutes 1–10080"),
            )
            ScheduleKind.Cron -> RoutineSchedule.Cron(cron.trim().ifEmpty { return bad("Check the schedule: write a cron expression") })
            ScheduleKind.Once -> RoutineSchedule.Once(parseLocalDateTime(once) ?: return bad("Check the schedule: use YYYY-MM-DD HH:MM"))
        }
        return Result.success(
            RoutineDraft(
                id = id, name = cleanName, personaId = personaId.trim(), projectDir = projectDir.trim().ifEmpty { null },
                prompt = prompt, schedule = schedule, enabled = enabled, timezone = timezone.trim().ifEmpty { null },
                access = access, missedRuns = missedRuns, notify = notify,
            ),
        )
    }
}

internal fun fieldsOf(d: RoutineDraft, clock: (Long) -> LocalStamp = ::localStamp): RoutineFields {
    val s = d.schedule
    val (h, m) = when (s) {
        is RoutineSchedule.Daily -> s.hour to s.minute
        is RoutineSchedule.Weekly -> s.hour to s.minute
        else -> 9 to 0
    }
    return RoutineFields(
        id = d.id, name = d.name, personaId = d.personaId, projectDir = d.projectDir.orEmpty(), prompt = d.prompt,
        kind = ScheduleKind.of(s),
        dayOfWeek = (s as? RoutineSchedule.Weekly)?.dayOfWeek ?: 1,
        hour = h.toString(), minute = pad2(m),
        every = ((s as? RoutineSchedule.Interval)?.everyMinutes ?: 60).toString(),
        cron = (s as? RoutineSchedule.Cron)?.expr ?: DEFAULT_CRON,
        once = (s as? RoutineSchedule.Once)?.at?.let { formatLocalDateTime(it, clock) }.orEmpty(),
        timezone = d.timezone.orEmpty(), access = d.access, missedRuns = d.missedRuns, notify = d.notify, enabled = d.enabled,
    )
}

/** Una rutina nueva: días laborables a las 9, activa, solo lectura. */
internal fun newRoutineDraft(personaId: String) = RoutineDraft(
    name = "", personaId = personaId, projectDir = null, prompt = "", schedule = RoutineSchedule.Cron(DEFAULT_CRON), enabled = true,
)
