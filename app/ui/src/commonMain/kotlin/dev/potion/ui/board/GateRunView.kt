package dev.potion.ui.board

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import dev.potion.ui.components.PotionIcons
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.material3.IconButton
import androidx.compose.material3.Icon
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.GateRun
import dev.potion.shared.protocol.GateStage
import dev.potion.shared.protocol.GateStatus
import dev.potion.shared.protocol.GateStep
import dev.potion.ui.components.GroupCard
import dev.potion.ui.components.SectionLabel
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import dev.potion.ui.theme.monoFamily

/** Una línea para la tarjeta del tablero: cómo van los gates deterministas (0024). */
fun gateSummary(run: GateRun, failures: Int = 0): String {
    val total = run.steps.size
    val passed = run.steps.count { it.status == GateStatus.Passed }
    val turn = if (run.stage == GateStage.Turn) "Turn · " else ""
    return turn + when (run.status) {
        GateStatus.Running -> "Gates $passed/$total…"
        GateStatus.Passed -> "Gates $passed/$total ✓"
        GateStatus.Failed -> "✕ ${run.steps.firstOrNull { it.status == GateStatus.Failed }?.name ?: "gates"}" + if (failures > 1) " · $failures× in a row" else ""
        GateStatus.Pending -> "Gates pending"
    }
}

/** "1.4s", "2m 05s": lo justo para comparar gates entre sí. */
fun gateDuration(ms: Long): String = when {
    ms < 1_000 -> "${ms}ms"
    ms < 60_000 -> "${ms / 100 / 10.0}s"
    else -> "${ms / 60_000}m ${(ms / 1_000 % 60).toString().padStart(2, '0')}s"
}

@Composable
private fun GateStatus.color(): Color = when (this) {
    GateStatus.Passed -> Potion.colors.ok
    GateStatus.Failed -> Potion.colors.err
    GateStatus.Running -> Potion.colors.info
    GateStatus.Pending -> Potion.colors.muted
}

/** Un punto por gate, para la tarjeta del tablero. */
@Composable
fun GateDots(run: GateRun, modifier: Modifier = Modifier) {
    Row(
        modifier.semantics { contentDescription = gateSummary(run) },
        horizontalArrangement = Arrangement.spacedBy(3.dp), verticalAlignment = Alignment.CenterVertically,
    ) {
        run.steps.forEach { Box(Modifier.size(7.dp).background(it.status.color(), CircleShape)) }
    }
}

/**
 * La verificación determinista de una tarjeta: cada gate del harness con su estado y duración, y la
 * salida del que falló (desplegable). Va aparte de la revisión del agente: esto lo dice el código.
 * `title` (la tarjeta) cuando se ve fuera del detalle, p. ej. en el chat.
 */
@Composable
fun GateRunCard(
    run: GateRun,
    modifier: Modifier = Modifier,
    title: String? = null,
    /** Vuelve a correr ese gate (nombre); null = sin botón. */
    onRerun: ((String) -> Unit)? = null,
    /** Abre la salida de un gate que falló en el panel Terminal; null = sin botón. */
    onOpenLog: ((GateStep) -> Unit)? = null,
    /** Fallos seguidos de la tarjeta (`Card.gateFailures`): añade "n× in a row" al resumen. */
    failures: Int? = null,
) {
    // Sin el padding de GroupCard: las filas llevan su propio margen para que el hover sea redondeado y no toque el borde.
    GroupCard(modifier, padding = false) {
        Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                SectionLabel("Gates · deterministic")
                Box(Modifier.weight(1f))
                Text(if (run.only != null) "Re-ran ${run.only} · ${gateSummary(run, failures ?: 0)}" else gateSummary(run, failures ?: 0), style = MaterialTheme.typography.labelMedium, color = run.status.color())
            }
            title?.let { Text(it, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold) }
        }
        Column(Modifier.padding(start = 8.dp, end = 8.dp, bottom = 8.dp)) { run.steps.forEach { s ->
            GateStepRow(s, onRerun?.takeIf { run.status != GateStatus.Running }?.let { f -> { f(s.name) } }, onOpenLog?.takeIf { s.output != null }?.let { f -> { f(s) } })
        } }
    }
}

@Composable
private fun GateStepRow(step: GateStep, onRerun: (() -> Unit)?, onOpenLog: (() -> Unit)?) {
    val c = Potion.colors
    var open by remember(step.status) { mutableStateOf(step.status == GateStatus.Failed) }
    val canOpen = step.output != null
    Column(Modifier.fillMaxWidth()) {
        Row(
            Modifier.fillMaxWidth().clip(PotionShapes.sm)
                .then(if (canOpen) Modifier.clickable(role = Role.Button, onClickLabel = if (open) "Hide output" else "Show output") { open = !open } else Modifier)
                .padding(horizontal = 8.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(Modifier.size(18.dp), contentAlignment = Alignment.Center) {
                when (step.status) {
                    GateStatus.Running -> CircularProgressIndicator(Modifier.size(14.dp), color = c.info, strokeWidth = 2.dp)
                    GateStatus.Passed -> Text("✓", color = c.ok, fontWeight = FontWeight.Bold)
                    GateStatus.Failed -> Text("✕", color = c.err, fontWeight = FontWeight.Bold)
                    GateStatus.Pending -> Box(Modifier.size(7.dp).background(c.muted, CircleShape))
                }
            }
            Text(step.name, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = if (step.status == GateStatus.Pending) c.muted else c.fg)
            step.durationMs?.let { Text(gateDuration(it), style = MaterialTheme.typography.labelMedium, color = c.muted) }
            onOpenLog?.let { RowIcon(PotionIcons.Terminal, "Open ${step.name} output in terminal", it) }
            onRerun?.let { RowIcon(PotionIcons.Refresh, "Re-run ${step.name}", it) }
        }
        AnimatedVisibility(open && canOpen) {
            SelectionContainer(Modifier.padding(start = 8.dp, end = 8.dp, top = 2.dp, bottom = 8.dp)) {
                Box(
                    Modifier.fillMaxWidth().heightIn(max = 220.dp).clip(PotionShapes.sm).background(c.surface2)
                        .verticalScroll(rememberScrollState()).horizontalScroll(rememberScrollState()).padding(12.dp),
                ) {
                    Text(step.output.orEmpty().trimEnd(), style = MaterialTheme.typography.bodySmall, fontFamily = monoFamily(), color = c.fg)
                }
            }
        }
    }
}

@Composable
private fun RowIcon(icon: ImageVector, label: String, onClick: () -> Unit) {
    IconButton(onClick, Modifier.size(24.dp)) { Icon(icon, label, Modifier.size(14.dp), tint = Potion.colors.muted) }
}
