package dev.potion.ui.chat

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.PlainTooltip
import androidx.compose.material3.Text
import androidx.compose.material3.TooltipBox
import androidx.compose.material3.TooltipDefaults
import androidx.compose.material3.rememberTooltipState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.EffortLevel
import dev.potion.shared.protocol.ModelOption
import dev.potion.shared.protocol.PermissionMode
import dev.potion.shared.protocol.SessionSettings
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/**
 * Pie del compositor (prototipo: `.cfoot`): fuera de la caja, a la derecha y sin fondo.
 * `Opus 5.5 · Medium ▾` (modelo y esfuerzo) · `Auto ▾` (modo de permisos) · anillo de contexto.
 */
@Composable
fun ComposerFooter(
    settings: SessionSettings,
    models: List<ModelOption>,
    contextTokens: Long,
    onChange: (SessionSettings) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    Row(
        modifier.fillMaxWidth().padding(top = 6.dp, end = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp, Alignment.End),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ModelPicker(settings, models, enabled, onChange)
        ModePicker(settings, enabled, onChange)
        ContextRing(contextTokens)
    }
}

@Composable
private fun ModelPicker(settings: SessionSettings, models: List<ModelOption>, enabled: Boolean, onChange: (SessionSettings) -> Unit) {
    var open by remember { mutableStateOf(false) }
    val current = models.firstOrNull { it.value == settings.model }
    val efforts = current?.efforts ?: EffortLevel.entries
    Box {
        FooterPill(enabled, "Model and effort", { open = true }) {
            Text(modelLabel(settings.model, models), fontWeight = FontWeight.Medium, color = Potion.colors.fg)
            Text(" · " + effortLabel(settings.effort))
        }
        DropdownMenu(open, { open = false }) {
            MenuHeader("Model")
            (models.ifEmpty { listOf(ModelOption(settings.model, modelLabel(settings.model, models))) }).forEach { m ->
                DropdownMenuItem(
                    text = { Text(checked(m.value == settings.model, m.displayName)) },
                    onClick = {
                        open = false
                        // Si el modelo nuevo no admite el esfuerzo elegido, vuelve al suyo por defecto.
                        val effort = settings.effort?.takeIf { it in m.efforts }
                        onChange(settings.copy(model = m.value, effort = effort))
                    },
                )
            }
            if (efforts.isNotEmpty()) {
                HorizontalDivider()
                MenuHeader("Effort")
                DropdownMenuItem(text = { Text(checked(settings.effort == null, "Default")) }, onClick = { open = false; onChange(settings.copy(effort = null)) })
                efforts.forEach { e ->
                    DropdownMenuItem(text = { Text(checked(settings.effort == e, effortLabel(e))) }, onClick = { open = false; onChange(settings.copy(effort = e)) })
                }
            }
        }
    }
}

@Composable
private fun ModePicker(settings: SessionSettings, enabled: Boolean, onChange: (SessionSettings) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        FooterPill(enabled, "Permission mode", { open = true }) {
            Text(modeLabel(settings.permissionMode), fontWeight = FontWeight.Medium, color = Potion.colors.fg)
        }
        DropdownMenu(open, { open = false }) {
            MenuHeader("Mode")
            OFFERED_MODES.forEach { (mode, hint) ->
                DropdownMenuItem(
                    text = {
                        Column {
                            Text(checked(settings.permissionMode == mode, modeLabel(mode)))
                            Text(hint, style = MaterialTheme.typography.bodySmall)
                        }
                    },
                    onClick = { open = false; onChange(settings.copy(permissionMode = mode)) },
                )
            }
        }
    }
}

/** Los tres modos del prototipo. Los demás (aceptar ediciones, no preguntar) se muestran si la persona los trae. */
private val OFFERED_MODES = listOf(
    PermissionMode.Auto to "Decides, and asks before anything risky",
    PermissionMode.Plan to "Proposes a plan before touching anything",
    PermissionMode.Default to "Asks before every action",
)

@Composable
private fun FooterPill(enabled: Boolean, description: String, onClick: () -> Unit, content: @Composable () -> Unit) {
    Row(
        Modifier.clip(PotionShapes.xs)
            .clickable(enabled = enabled, role = Role.Button, onClickLabel = description, onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 5.dp)
            .semantics { contentDescription = description },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        androidx.compose.runtime.CompositionLocalProvider(
            androidx.compose.material3.LocalTextStyle provides MaterialTheme.typography.labelMedium.copy(color = Potion.colors.muted),
        ) { content() }
        Icon(PotionIcons.ChevronDown, null, Modifier.padding(start = 4.dp).size(12.dp), tint = Potion.colors.muted)
    }
}

@Composable
private fun MenuHeader(text: String) =
    Text(text, style = MaterialTheme.typography.labelSmall, modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp))

private fun checked(on: Boolean, label: String) = if (on) "✓  $label" else "     $label"

/** Nombre visible del modelo: el del catálogo de la cuenta y, si no está, el del alias del SDK. */
fun modelLabel(model: String, models: List<ModelOption> = emptyList()): String =
    models.firstOrNull { it.value == model }?.displayName ?: when (model.lowercase()) {
        "opus" -> "Opus 5.5"
        "sonnet" -> "Sonnet 5.5"
        "haiku" -> "Haiku 5.5"
        "fable" -> "Fable 5.2"
        else -> model
    }

fun effortLabel(e: EffortLevel?): String = when (e) {
    null -> "Default"
    EffortLevel.Low -> "Low"
    EffortLevel.Medium -> "Medium"
    EffortLevel.High -> "High"
    EffortLevel.XHigh -> "Extra high"
    EffortLevel.Max -> "Max"
}

fun modeLabel(m: PermissionMode): String = when (m) {
    PermissionMode.Auto -> "Auto"
    PermissionMode.Plan -> "Plan"
    PermissionMode.Default -> "Manual"
    PermissionMode.AcceptEdits -> "Accept edits"
    PermissionMode.DontAsk -> "Don't ask"
}

const val CONTEXT_WINDOW_TOKENS = 200_000L

/** Fracción de la ventana de contexto usada (0–1). */
fun contextFraction(tokens: Long): Float = (tokens.toFloat() / CONTEXT_WINDOW_TOKENS).coerceIn(0f, 1f)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ContextRing(tokens: Long) {
    val c = Potion.colors
    val fraction = contextFraction(tokens)
    val pct = (fraction * 100).toInt()
    val label = "Context: $pct% (${tokens / 1000}k of ${CONTEXT_WINDOW_TOKENS / 1000}k)"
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
