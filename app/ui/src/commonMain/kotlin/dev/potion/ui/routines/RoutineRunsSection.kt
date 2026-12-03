package dev.potion.ui.routines

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.RoutineRun
import dev.potion.shared.protocol.RoutineRunStatus
import dev.potion.shared.protocol.RoutineTrigger
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.board.ago
import dev.potion.ui.components.EmptyHint
import dev.potion.ui.components.IconAction
import dev.potion.ui.components.InsetCard
import dev.potion.ui.components.ListRow
import dev.potion.ui.components.LoadingBox
import dev.potion.ui.components.PillSize
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.RowDensity
import dev.potion.ui.components.StatusPill
import dev.potion.ui.theme.Potion

/** Título de la sesión asociada a la corrida (sin el prefijo "Persona · "), o «Run» si no hay título: la fila ya muestra «hace N» al lado. */
internal fun runTitle(run: RoutineRun, sessions: List<SessionSummary>): String {
    val sessionTitle = run.sessionId
        ?.let { sid -> sessions.firstOrNull { it.id == sid } }
        ?.title
        ?.let { it.substringAfter(" · ", it).trim() }
        ?.ifEmpty { null }
    return sessionTitle ?: "Run"
}

/** «5 min ago · manual · 17 s»: cuándo, quién la disparó y cuánto duró. */
internal fun runMeta(run: RoutineRun, now: Long): String = listOfNotNull(
    ago(run.startedAt, now),
    if (run.trigger == RoutineTrigger.Manual) "manual" else "scheduled",
    run.endedAt?.let { runDuration((it - run.startedAt).coerceAtLeast(0)) },
).joinToString(" · ")

/** Historial de ejecuciones de una rutina: estado, hora, enlace a la sesión y error si lo hubo. */
@Composable
fun RoutineRunsSection(
    routineId: String,
    routineName: String,
    runs: List<RoutineRun>,
    loading: Boolean,
    now: Long,
    onOpenSession: (String) -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
    sessions: List<SessionSummary> = emptyList(),
) {
    val c = Potion.colors
    InsetCard(
        modifier = modifier.testTag("routine_runs_$routineId"),
        color = c.surface3,
        spacing = 6.dp,
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Run history · $routineName", Modifier.weight(1f), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
            IconAction(PotionIcons.Close, "Close run history", onClose, size = 28.dp)
        }
        when {
            loading && runs.isEmpty() -> LoadingBox(Modifier.fillMaxWidth().padding(vertical = 12.dp))
            runs.isEmpty() -> EmptyHint("No runs yet.")
            else -> runs.forEach { run ->
                val title = runTitle(run, sessions)
                val subtitle = run.error ?: run.summary
                val missed = run.status == RoutineRunStatus.Missed
                ListRow(
                    title = if (missed) "Missed while the hub was off" else title,
                    titleColor = if (missed) c.muted else androidx.compose.ui.graphics.Color.Unspecified,
                    onClick = run.sessionId?.let { sid -> { onOpenSession(sid) } },
                    subtitle = subtitle,
                    subtitleColor = if (run.error != null) c.err else c.muted,
                    meta = runMeta(run, now),
                    leading = { StatusPill(runStatusLabel(run.status), runStatusTone(run.status), size = PillSize.Small) },
                    density = RowDensity.Compact,
                    onClickLabel = run.sessionId?.let { "Open session $title" },
                )
            }
        }
    }
}
