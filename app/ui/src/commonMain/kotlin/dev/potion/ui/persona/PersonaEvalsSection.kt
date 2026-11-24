package dev.potion.ui.persona

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.EvalOutcome
import dev.potion.shared.protocol.EvalResult
import dev.potion.shared.protocol.VariantScore
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

private sealed interface EvalsLoadState {
    data object Loading : EvalsLoadState
    data class Loaded(val runs: List<EvalResult>) : EvalsLoadState
    data object Failed : EvalsLoadState
}

/** Formatea una nota 0–10 sin decimales innecesarios (`9/10` o `8.5/10`). */
fun formatEvalScore(score: Double): String {
    val whole = score.toInt()
    val text = if (score == whole.toDouble()) whole.toString() else score.toString()
    return "$text/10"
}

/** Texto corto del ganador para mostrar en la cabecera de cada corrida. */
fun evalWinnerLabel(eval: EvalResult): String =
    if (eval.winner == "tie") "Tie" else "Winner: ${eval.winner}"

/**
 * Sección de solo lectura en el editor de personas: muestra las últimas corridas de eval A/B
 * (ganador, notas 0–10 y motivo del juez).
 */
@Composable
internal fun PersonaEvalsSection(
    loadEvals: suspend () -> List<EvalResult>,
    modifier: Modifier = Modifier,
) {
    val c = Potion.colors
    val state by produceState<EvalsLoadState>(EvalsLoadState.Loading, loadEvals) {
        value = runCatching { loadEvals() }
            .fold(onSuccess = { EvalsLoadState.Loaded(it) }, onFailure = { EvalsLoadState.Failed })
    }
    Column(modifier.fillMaxWidth().testTag("persona_evals_section"), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Evals", style = MaterialTheme.typography.labelLarge)
        when (val s = state) {
            EvalsLoadState.Loading -> Text(
                "Loading evals…",
                style = MaterialTheme.typography.bodySmall,
                color = c.muted,
                modifier = Modifier.testTag("persona_evals_loading"),
            )
            EvalsLoadState.Failed -> Text(
                "Couldn't load evals.",
                style = MaterialTheme.typography.bodySmall,
                color = c.err,
                modifier = Modifier.testTag("persona_evals_error"),
            )
            is EvalsLoadState.Loaded -> if (s.runs.isEmpty()) {
                Text(
                    "No evals yet.",
                    style = MaterialTheme.typography.bodySmall,
                    color = c.muted,
                    modifier = Modifier.testTag("persona_evals_empty"),
                )
            } else {
                s.runs.take(10).forEach { eval -> EvalRunCard(eval) }
            }
        }
    }
}

@Composable
private fun EvalRunCard(eval: EvalResult) {
    val c = Potion.colors
    Column(
        Modifier.fillMaxWidth()
            .background(c.surface2, PotionShapes.md)
            .border(1.dp, c.border, PotionShapes.md)
            .padding(12.dp)
            .testTag("eval_run_${eval.id}"),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                eval.task,
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.Medium,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Box(Modifier.testTag("eval_winner_${eval.id}")) {
                StatusPill(evalWinnerLabel(eval), if (eval.winner == "tie") Tone.Neutral else Tone.Ok)
            }
        }
        eval.scores.forEach { score -> VariantScoreRow(score, isWinner = score.label == eval.winner) }
    }
}

@Composable
private fun VariantScoreRow(score: VariantScore, isWinner: Boolean) {
    val c = Potion.colors
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(
                score.label,
                style = MaterialTheme.typography.labelMedium,
                color = if (isWinner) c.ok else c.fg,
                modifier = Modifier.weight(1f),
            )
            if (score.outcome != EvalOutcome.Success) {
                Text(score.outcome.name.lowercase(), style = MaterialTheme.typography.labelSmall, color = c.warn)
            }
            Text(
                formatEvalScore(score.score),
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                color = if (isWinner) c.ok else c.muted,
            )
        }
        if (score.reason.isNotBlank()) {
            Text(score.reason, style = MaterialTheme.typography.bodySmall, color = c.muted)
        }
    }
}
