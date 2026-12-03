package dev.potion.ui.routines

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.RoutineDraft
import dev.potion.shared.protocol.RoutineSchedule
import dev.potion.ui.components.LabeledField
import dev.potion.ui.components.SegmentChip
import dev.potion.ui.components.SegmentStyle

internal enum class ScheduleKind { Daily, Weekly, Interval }

internal val WeekDays = listOf("Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat")

/** Nombre corto del día de la semana (0 = Sun .. 6 = Sat, misma convención que `Date.getDay()` en el hub). */
internal fun weekDayName(dayOfWeek: Int): String = WeekDays.getOrElse(dayOfWeek) { dayOfWeek.toString() }

/** Selector de programación (diaria, semanal o intervalo) dentro del editor de rutinas. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun SchedulePickerSection(
    kind: ScheduleKind,
    dayOfWeek: Int,
    hourText: String,
    minuteText: String,
    everyText: String,
    onKindChange: (ScheduleKind) -> Unit,
    onDayChange: (Int) -> Unit,
    onHourChange: (String) -> Unit,
    onMinuteChange: (String) -> Unit,
    onEveryChange: (String) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Schedule", style = MaterialTheme.typography.labelLarge)
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            SegmentChip("daily", kind == ScheduleKind.Daily, Modifier.testTag("routine_kind_daily")) {
                onKindChange(ScheduleKind.Daily)
            }
            SegmentChip("weekly", kind == ScheduleKind.Weekly, Modifier.testTag("routine_kind_weekly")) {
                onKindChange(ScheduleKind.Weekly)
            }
            SegmentChip("interval", kind == ScheduleKind.Interval, Modifier.testTag("routine_kind_interval")) {
                onKindChange(ScheduleKind.Interval)
            }
        }
    }

    when (kind) {
        ScheduleKind.Daily, ScheduleKind.Weekly -> {
            if (kind == ScheduleKind.Weekly) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    WeekDays.forEachIndexed { index, label ->
                        SegmentChip(
                            text = label,
                            selected = dayOfWeek == index,
                            modifier = Modifier.testTag("routine_day_$index"),
                            style = SegmentStyle.Soft,
                        ) { onDayChange(index) }
                    }
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                LabeledField(
                    label = "Hour",
                    value = hourText,
                    number = true,
                    modifier = Modifier.weight(1f),
                    fieldModifier = Modifier.testTag("routine_hour"),
                ) { onHourChange(it) }
                LabeledField(
                    label = "Minute",
                    value = minuteText,
                    number = true,
                    modifier = Modifier.weight(1f),
                    fieldModifier = Modifier.testTag("routine_minute"),
                ) { onMinuteChange(it) }
            }
        }
        ScheduleKind.Interval -> {
            LabeledField(
                label = "Every N minutes",
                value = everyText,
                number = true,
                fieldModifier = Modifier.testTag("routine_every"),
            ) { onEveryChange(it) }
        }
    }
}

internal fun previewSchedule(
    kind: ScheduleKind,
    dayOfWeek: Int,
    hourText: String,
    minuteText: String,
    everyText: String,
): RoutineSchedule {
    val h = hourText.trim().toIntOrNull()?.coerceIn(0, 23) ?: 9
    val m = minuteText.trim().toIntOrNull()?.coerceIn(0, 59) ?: 0
    val every = everyText.trim().toIntOrNull()?.coerceIn(1, 10_080) ?: 60
    return when (kind) {
        ScheduleKind.Daily -> RoutineSchedule.Daily(h, m)
        ScheduleKind.Weekly -> RoutineSchedule.Weekly(dayOfWeek.coerceIn(0, 6), h, m)
        ScheduleKind.Interval -> RoutineSchedule.Interval(every)
    }
}

internal fun buildRoutineDraft(
    id: String?,
    name: String,
    personaId: String,
    projectDir: String,
    prompt: String,
    kind: ScheduleKind,
    dayOfWeek: Int,
    hourText: String,
    minuteText: String,
    everyText: String,
    enabled: Boolean,
): Result<RoutineDraft> {
    val cleanName = name.trim()
    if (cleanName.isEmpty()) return Result.failure(IllegalArgumentException("The routine needs a name."))
    val cleanPersona = personaId.trim()
    if (cleanPersona.isEmpty()) return Result.failure(IllegalArgumentException("Pick a persona for the routine."))
    if (prompt.trim().isEmpty()) return Result.failure(IllegalArgumentException("The routine needs a prompt."))
    val schedule = when (kind) {
        ScheduleKind.Daily -> {
            val h = parseIntInRange(hourText, "Hour", 0, 23) ?: return Result.failure(IllegalArgumentException("Hour must be 0–23."))
            val m = parseIntInRange(minuteText, "Minute", 0, 59) ?: return Result.failure(IllegalArgumentException("Minute must be 0–59."))
            RoutineSchedule.Daily(h, m)
        }
        ScheduleKind.Weekly -> {
            val h = parseIntInRange(hourText, "Hour", 0, 23) ?: return Result.failure(IllegalArgumentException("Hour must be 0–23."))
            val m = parseIntInRange(minuteText, "Minute", 0, 59) ?: return Result.failure(IllegalArgumentException("Minute must be 0–59."))
            RoutineSchedule.Weekly(dayOfWeek.coerceIn(0, 6), h, m)
        }
        ScheduleKind.Interval -> {
            val every = parseIntInRange(everyText, "Interval", 1, 10_080) ?: return Result.failure(IllegalArgumentException("Interval must be 1–10080."))
            RoutineSchedule.Interval(every)
        }
    }
    return Result.success(
        RoutineDraft(
            id = id,
            name = cleanName,
            personaId = cleanPersona,
            projectDir = projectDir.trim().ifEmpty { null },
            prompt = prompt,
            schedule = schedule,
            enabled = enabled,
        ),
    )
}

private fun parseIntInRange(raw: String, @Suppress("UNUSED_PARAMETER") label: String, min: Int, max: Int): Int? =
    raw.trim().toIntOrNull()?.takeIf { it in min..max }
