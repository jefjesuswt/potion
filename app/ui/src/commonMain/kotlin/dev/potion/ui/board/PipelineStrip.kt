package dev.potion.ui.board

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.components.HintTooltip
import dev.potion.ui.components.MiniSpinner
import dev.potion.ui.components.PillSize
import dev.potion.ui.components.PopEffect
import dev.potion.ui.components.PulseRing
import dev.potion.ui.components.ShakeEffect
import dev.potion.ui.components.StatusDot
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import dev.potion.ui.components.WaitingDots
import dev.potion.ui.theme.Potion
import kotlinx.coroutines.delay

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
 * La tira del pipeline en el tile del tablero: Build · Gates · Review · Done repartidos a todo el ancho,
 * unidos por una línea, con animación según la actividad del paso actual, tooltip al mantener pulsado
 * (o pasar el ratón) y el badge de reintentos (↻n).
 */
@Composable
internal fun PipelineStrip(
    card: Card,
    onNode: (PipeNode) -> Unit,
    modifier: Modifier = Modifier,
    compact: Boolean = false,
    sessions: List<SessionSummary> = emptyList(),
) {
    val steps = pipelineSteps(card)
    val c = Potion.colors
    // Las animaciones de una sola vez (Passed/Failed) solo se disparan al ver un cambio vivo, nunca al abrir el tablero.
    var lastStates by remember(card.id) { mutableStateOf(steps.associate { it.node to it.state }) }
    var oneShot by remember(card.id) { mutableStateOf<Map<PipeNode, StepActivity>>(emptyMap()) }
    LaunchedEffect(steps) {
        val triggered = buildMap {
            steps.forEach { step ->
                val act = stepActivity(card, step, sessions, previous = lastStates[step.node])
                if (act == StepActivity.Passed || act == StepActivity.Failed) put(step.node, act)
            }
        }
        lastStates = steps.associate { it.node to it.state }
        if (triggered.isNotEmpty()) {
            oneShot = triggered
            delay(if (StepActivity.Failed in triggered.values) 400L else 300L)
            oneShot = emptyMap()
        }
    }

    val retryCount = retries(card)
    Column(modifier.fillMaxWidth().testTag("pipeline_${card.id}"), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            steps.forEachIndexed { i, step ->
                if (i > 0) {
                    val doneBefore = steps[i - 1].state == StepState.Done
                    Box(
                        Modifier.weight(1f).padding(horizontal = 2.dp).height(1.5.dp)
                            .background(if (doneBefore) c.ok.copy(alpha = 0.55f) else c.border),
                    )
                }
                val activity = oneShot[step.node] ?: stepActivity(card, step, sessions)
                Node(card, step, activity, sessions, showLabel = !compact, onNode)
            }
            if (!compact && retryCount > 0) {
                Spacer(Modifier.width(6.dp))
                RetryBadge(retryCount)
            }
        }
        if (compact) {
            val focus = steps.firstOrNull { it.state != StepState.Done } ?: steps.last()
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    focus.node.label,
                    style = MaterialTheme.typography.labelMedium,
                    color = focus.state.colors().second,
                    maxLines = 1,
                    softWrap = false,
                )
                Spacer(Modifier.weight(1f))
                RetryBadge(retryCount)
            }
        }
    }
}

/** Ancho de columna por debajo del cual la tira va compacta (tile con 16dp de padding a cada lado). */
internal const val PIPELINE_FULL_COLUMN = 290f

@Composable
private fun Node(
    card: Card,
    step: PipeStep,
    activity: StepActivity,
    sessions: List<SessionSummary>,
    showLabel: Boolean,
    onNode: (PipeNode) -> Unit,
) {
    val (_, fg) = step.state.colors()
    val tip = stepTooltip(card, step, sessions)
    HintTooltip(
        text = tip,
        tipTag = "pipeline_step_tip",
        onClick = { onNode(step.node) },
        onClickLabel = "Open ${step.node.label}",
        role = Role.Button,
        modifier = Modifier
            .testTag("pipeline_step_${step.node.name.lowercase()}")
            .clip(CircleShape)
            .semantics(mergeDescendants = true) {
                contentDescription = "${step.node.label}: ${step.state.name.lowercase()}"
                stateDescription = activity.name.lowercase()
            },
    ) {
        Row(
            Modifier.padding(horizontal = if (showLabel) 4.dp else 5.dp, vertical = if (showLabel) 4.dp else 5.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            StepIndicator(fg, activity)
            if (showLabel) {
                Spacer(Modifier.width(4.dp))
                Text(
                    step.node.label,
                    style = MaterialTheme.typography.labelMedium,
                    color = if (step.state == StepState.Todo && activity == StepActivity.Idle) Potion.colors.muted else Potion.colors.fg,
                    maxLines = 1,
                    softWrap = false,
                )
            }
        }
    }
}

@Composable
private fun StepIndicator(color: Color, activity: StepActivity) {
    when (activity) {
        StepActivity.Running -> MiniSpinner(color)
        StepActivity.Waiting -> Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            StatusDot(color)
            WaitingDots(color)
        }
        StepActivity.Ready -> PulseRing(Potion.colors.info)
        StepActivity.Passed -> PopEffect(active = true) { StatusDot(color) }
        StepActivity.Failed -> ShakeEffect(active = true) { StatusDot(color) }
        StepActivity.Idle -> StatusDot(color)
    }
}

@Composable
private fun RetryBadge(n: Int) {
    val tone = when (retryLevel(n)) {
        RetryLevel.None -> return
        RetryLevel.Warn -> Tone.Warn
        RetryLevel.Alert -> Tone.Err
    }
    StatusPill("↻$n", tone, Modifier.semantics { contentDescription = "$n retries" }.testTag("retries"), size = PillSize.Small)
}
