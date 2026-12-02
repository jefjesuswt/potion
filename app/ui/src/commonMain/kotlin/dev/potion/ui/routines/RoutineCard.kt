package dev.potion.ui.routines

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.Routine
import dev.potion.shared.protocol.RoutineDraft
import dev.potion.shared.protocol.RoutineRunStatus
import dev.potion.shared.protocol.RoutineSchedule
import dev.potion.ui.components.InsetCard
import dev.potion.ui.components.PillSize
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import dev.potion.ui.theme.Potion

fun scheduleLabel(schedule: RoutineSchedule): String = when (schedule) {
    is RoutineSchedule.Daily -> "daily ${pad2(schedule.hour)}:${pad2(schedule.minute)}"
    is RoutineSchedule.Weekly -> "weekly ${weekDayName(schedule.dayOfWeek)} ${pad2(schedule.hour)}:${pad2(schedule.minute)}"
    is RoutineSchedule.Interval -> "interval ${schedule.everyMinutes}m"
}

fun runStatusLabel(status: RoutineRunStatus): String = when (status) {
    RoutineRunStatus.Running -> "running"
    RoutineRunStatus.Success -> "success"
    RoutineRunStatus.Error -> "error"
    RoutineRunStatus.Interrupted -> "interrupted"
}

fun runStatusTone(status: RoutineRunStatus): Tone = when (status) {
    RoutineRunStatus.Running -> Tone.Info
    RoutineRunStatus.Success -> Tone.Ok
    RoutineRunStatus.Error -> Tone.Err
    RoutineRunStatus.Interrupted -> Tone.Warn
}

internal fun draftFromRoutine(routine: Routine) = RoutineDraft(
    id = routine.id,
    name = routine.name,
    personaId = routine.personaId,
    projectDir = routine.projectDir,
    prompt = routine.prompt,
    schedule = routine.schedule,
    enabled = routine.enabled,
)

internal fun nextRunLabel(nextRunAt: Long?, now: Long): String {
    if (nextRunAt == null) return "next —"
    val diffMin = (nextRunAt - now) / 60_000
    return when {
        diffMin <= 0 -> "next soon"
        diffMin < 60 -> "next in $diffMin min"
        diffMin < 60 * 24 -> {
            val h = diffMin / 60
            val m = diffMin % 60
            if (m == 0L) "next in $h h" else "next in $h h $m min"
        }
        else -> "next in ${diffMin / (60 * 24)} d"
    }
}

private fun pad2(n: Int): String = n.toString().padStart(2, '0')

/** Tarjeta de una rutina en la lista: estado, horario, toggle y acciones de ejecución/historial. */
@Composable
internal fun RoutineCard(
    routine: Routine,
    personaName: String,
    now: Long,
    selected: Boolean,
    onEdit: () -> Unit,
    onToggle: (Boolean) -> Unit,
    onRunNow: () -> Unit,
    onToggleRuns: () -> Unit,
) {
    val c = Potion.colors
    InsetCard(
        modifier = Modifier.testTag("routine_item_${routine.id}"),
        color = c.surface2,
        border = c.border,
        spacing = 6.dp,
        selected = selected,
        onClickLabel = "Edit ${routine.name}",
        onClick = onEdit,
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                routine.name,
                Modifier.weight(1f),
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            routine.lastStatus?.let { status ->
                StatusPill(runStatusLabel(status), runStatusTone(status), size = PillSize.Small)
            }
            Switch(
                checked = routine.enabled,
                onCheckedChange = onToggle,
                modifier = Modifier.testTag("routine_toggle_${routine.id}"),
            )
        }
        Text(
            "$personaName · ${scheduleLabel(routine.schedule)}",
            style = MaterialTheme.typography.bodySmall,
            color = c.muted,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        if (!routine.enabled) {
            StatusPill("Paused", Tone.Warn, size = PillSize.Small)
        } else {
            Text(
                nextRunLabel(routine.nextRunAt, now),
                style = MaterialTheme.typography.bodySmall,
                color = c.muted,
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            SecondaryPill("Run now", onRunNow, Modifier.testTag("routine_run_${routine.id}"))
            SecondaryPill("History", onToggleRuns, Modifier.testTag("routine_runs_toggle_${routine.id}"))
        }
    }
}
