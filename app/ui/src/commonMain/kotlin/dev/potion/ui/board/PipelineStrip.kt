package dev.potion.ui.board

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.Card
import dev.potion.ui.theme.Potion

/** Fondo y color de un paso del loop o del pipeline: verde hecho, rojo fallido, azul en curso, gris pendiente. */
@Composable
internal fun StepState.colors(): Pair<Color, Color> {
    val c = Potion.colors
    return when (this) {
        StepState.Done -> c.okBg to c.ok
        StepState.Failed -> c.errBg to c.err
        StepState.Current -> c.infoBg to c.info
        StepState.Todo -> c.surface2 to c.muted
    }
}

/**
 * La tira del pipeline en el tile del tablero: Build · Gates · Review · Done, cada nodo pulsable,
 * y el badge de reintentos (↻n, ámbar desde 1 y rojo desde [RETRY_ALERT]).
 */
@Composable
internal fun PipelineStrip(card: Card, onNode: (PipeNode) -> Unit, modifier: Modifier = Modifier, compact: Boolean = false) {
    val steps = pipelineSteps(card)
    // Los cuatro nombres necesitan ~250dp; en un tile más estrecho se partían letra a letra. Compacto: puntos + el paso en foco.
    // ponytail: [compact] lo decide quien conoce el ancho (la rejilla); BoxWithConstraints rompe con IntrinsicSize.Min.
    Row(modifier.testTag("pipeline_${card.id}"), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(if (compact) 0.dp else 2.dp)) {
        steps.forEachIndexed { i, step ->
            if (compact && i > 0) Box(Modifier.width(10.dp).height(1.5.dp).background(Potion.colors.border))
            Node(step, showLabel = !compact, onNode)
        }
        if (compact) (steps.firstOrNull { it.state != StepState.Done } ?: steps.last()).let { focus ->
            Text(focus.node.label, Modifier.padding(start = 6.dp), style = MaterialTheme.typography.labelMedium, color = focus.state.colors().second, maxLines = 1, softWrap = false)
        }
        Spacer(Modifier.weight(1f))
        RetryBadge(retries(card))
    }
}

/** Ancho de columna por debajo del cual la tira va compacta (tile con 16dp de padding a cada lado). */
internal const val PIPELINE_FULL_COLUMN = 290f

@Composable
private fun Node(step: PipeStep, showLabel: Boolean, onNode: (PipeNode) -> Unit) {
    val (_, fg) = step.state.colors()
    Row(
        Modifier.clip(CircleShape).clickable(role = Role.Button, onClickLabel = "Open ${step.node.label}") { onNode(step.node) }
            .semantics(mergeDescendants = true) { contentDescription = "${step.node.label}: ${step.state.name.lowercase()}" }
            .padding(horizontal = if (showLabel) 6.dp else 5.dp, vertical = if (showLabel) 4.dp else 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(8.dp).background(fg, CircleShape))
        if (showLabel) {
            Spacer(Modifier.width(5.dp))
            Text(step.node.label, style = MaterialTheme.typography.labelMedium, color = if (step.state == StepState.Todo) Potion.colors.muted else Potion.colors.fg, maxLines = 1, softWrap = false)
        }
    }
}

@Composable
private fun RetryBadge(n: Int) {
    val c = Potion.colors
    val (bg, fg) = when (retryLevel(n)) {
        RetryLevel.None -> return
        RetryLevel.Warn -> c.warnBg to c.warn
        RetryLevel.Alert -> c.errBg to c.err
    }
    Text(
        "↻$n", Modifier.clip(CircleShape).background(bg).padding(horizontal = 8.dp, vertical = 2.dp)
            .semantics { contentDescription = "$n retries" }.testTag("retries"),
        style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold, color = fg, maxLines = 1, softWrap = false,
    )
}
