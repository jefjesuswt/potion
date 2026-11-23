package dev.potion.ui.chat

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.PlainTooltip
import androidx.compose.material3.Text
import androidx.compose.material3.TooltipBox
import androidx.compose.material3.TooltipDefaults
import androidx.compose.material3.rememberTooltipState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion

/**
 * Pie del compositor (prototipo: `.cfoot`): fuera de la caja, alineado a la derecha y sin fondo.
 * Muestra el modelo de la persona y el anillo de contexto. Elegir modelo, esfuerzo y modo
 * (auto / plan / manual) llegará cuando el hub sepa cambiarlos en una sesión viva.
 */
@Composable
fun ComposerFooter(model: String, contextTokens: Long, modifier: Modifier = Modifier) {
    Row(
        modifier.fillMaxWidth().padding(top = 6.dp, end = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.End),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(modelLabel(model), style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Medium), color = Potion.colors.fg)
        ContextRing(contextTokens)
    }
}

/** Nombre visible del modelo: los alias del Agent SDK apuntan a la última versión de cada familia. */
fun modelLabel(model: String): String = when (model.lowercase()) {
    "opus" -> "Opus 5.5"
    "sonnet" -> "Sonnet 5.5"
    "haiku" -> "Haiku 5.5"
    "fable" -> "Fable 5.2"
    else -> model
}

const val CONTEXT_WINDOW_TOKENS = 200_000L

/** Fracción de la ventana de contexto usada (0–1), con el mismo redondeo que muestra el anillo. */
fun contextFraction(tokens: Long): Float = (tokens.toFloat() / CONTEXT_WINDOW_TOKENS).coerceIn(0f, 1f)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ContextRing(tokens: Long) {
    val c = Potion.colors
    val fraction = contextFraction(tokens)
    val pct = (fraction * 100).toInt()
    val label = "Contexto: $pct % (${tokens / 1000}k de ${CONTEXT_WINDOW_TOKENS / 1000}k)"
    TooltipBox(
        positionProvider = TooltipDefaults.rememberTooltipPositionProvider(),
        tooltip = { PlainTooltip { Text(label) } },
        state = rememberTooltipState(),
    ) {
        Box(Modifier.size(28.dp).semantics { contentDescription = label }, contentAlignment = Alignment.Center) {
            val track = c.surface3
            val value = if (fraction > 0.8f) c.warnFill else c.fg
            Canvas(Modifier.size(16.dp)) {
                val stroke = 2.4.dp.toPx()
                val inset = stroke / 2
                val arc = Size(size.width - stroke, size.height - stroke)
                drawArc(track, 0f, 360f, false, Offset(inset, inset), arc, style = Stroke(stroke))
                if (fraction > 0f) drawArc(value, -90f, 360f * fraction, false, Offset(inset, inset), arc, style = Stroke(stroke, cap = StrokeCap.Round))
            }
        }
    }
}
