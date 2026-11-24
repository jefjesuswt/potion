package dev.potion.ui.board

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.GateRun
import dev.potion.shared.protocol.GateStatus
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/** Qué gates cambiaron de estado de una pasada a la siguiente: "unit tests ✕→✓". Los pendientes no cuentan. */
fun gateChanges(prev: GateRun?, cur: GateRun): List<String> {
    if (prev == null) return emptyList()
    val before = prev.steps.associate { it.name to it.status }
    return cur.steps.mapNotNull { s ->
        val was = before[s.name] ?: return@mapNotNull null
        if (was == s.status || was == GateStatus.Pending || s.status == GateStatus.Pending) null else "${s.name} ${was.mark()}→${s.status.mark()}"
    }
}

private fun GateStatus.mark(): String = when (this) {
    GateStatus.Passed -> "✓"
    GateStatus.Failed -> "✕"
    GateStatus.Running -> "…"
    GateStatus.Pending -> "·"
}

/** "only e2e" si se volvió a correr un solo gate ("Turn · " ya lo dice [gateSummary]). */
private fun runKind(run: GateRun): String? = run.only?.let { "only $it" }

/**
 * Las pasadas anteriores de una tarjeta (sin la actual), la más reciente arriba, con lo que cambió respecto
 * a la de antes. Plegada por defecto: sirve para ver si el worker arregló un gate y rompió otro.
 */
@Composable
fun GateHistory(history: List<GateRun>, current: GateRun?, now: Long, modifier: Modifier = Modifier) {
    val previous = history.filter { it.startedAt != current?.startedAt }
    if (previous.isEmpty()) return
    val c = Potion.colors
    var open by remember { mutableStateOf(false) }
    Column(modifier.fillMaxWidth().testTag("gate_history")) {
        Row(
            Modifier.fillMaxWidth().clip(PotionShapes.sm).clickable(role = Role.Button) { open = !open }.padding(vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Icon(if (open) PotionIcons.ChevronDown else PotionIcons.ChevronRight, null, Modifier.size(14.dp), tint = c.muted)
            Text("Previous runs (${previous.size})", style = MaterialTheme.typography.labelMedium, color = c.muted)
        }
        AnimatedVisibility(open) {
            Column(Modifier.padding(start = 20.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                previous.indices.reversed().forEach { i ->
                    val run = previous[i]
                    val changed = gateChanges(previous.getOrNull(i - 1), run)
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        GateDots(run)
                        Text(
                            listOfNotNull(ago(run.finishedAt ?: run.startedAt, now), runKind(run), gateSummary(run)).joinToString(" · "),
                            style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis,
                        )
                    }
                    if (changed.isNotEmpty()) Text(changed.joinToString(", "), Modifier.padding(start = 4.dp), style = MaterialTheme.typography.bodySmall, color = c.muted)
                }
            }
        }
    }
}
