package dev.potion.ui.chat

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.Quota
import dev.potion.shared.protocol.QuotaWindow
import dev.potion.shared.protocol.RuntimeUsage
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import kotlin.time.Clock

/** A partir de aquí el hub pausa la cola (SPEC §6.1): el anillo y las barras se ponen en aviso. */
const val QUOTA_WARN = 0.7

/** "Resets in 25 min", "Resets in 2 h 10 min", "Resets in 3 d". [resetsAt] va en segundos. */
fun resetsIn(resetsAt: Long?, nowMs: Long): String {
    if (resetsAt == null) return "Reset time unknown"
    val min = ((resetsAt * 1000 - nowMs) / 60_000).coerceAtLeast(0)
    return when {
        min < 1 -> "Resets now"
        min < 60 -> "Resets in $min min"
        min < 60 * 24 -> "Resets in ${min / 60} h" + (min % 60).let { if (it == 0L) "" else " $it min" }
        else -> "Resets in ${min / (60 * 24)} d"
    }
}

/**
 * El anillo del pie, como en Claude Code: lo usado de la ventana de 5 h. Al pulsarlo se abren los
 * límites del plan (5 h y semanal) y el contexto de esta sesión.
 */
@Composable
fun UsageRing(quota: Quota?, contextTokens: Long) {
    val c = Potion.colors
    var open by remember { mutableStateOf(false) }
    val five = quota?.fiveHour?.utilization ?: 0.0
    val label = if (quota?.fiveHour == null) "Plan usage" else "Plan usage: ${pct(five)} of the 5-hour limit"
    Box {
        Box(
            Modifier.size(28.dp).clip(PotionShapes.pill)
                .clickable(role = Role.Button, onClickLabel = "Show usage limits") { open = true }
                .semantics { contentDescription = label },
            contentAlignment = Alignment.Center,
        ) {
            Ring(five.toFloat(), if (five >= QUOTA_WARN) c.warnFill else c.fg, c.surface3)
        }
        ComposerMenu(open, { open = false }, width = 300.dp) {
            Column(Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Text("Plan usage limits", style = MaterialTheme.typography.titleSmall)
                val now = Clock.System.now().toEpochMilliseconds()
                if (quota == null) {
                    Text("The hub hasn't reported your usage yet.", style = MaterialTheme.typography.bodySmall, color = c.muted)
                } else {
                    UsageRow("5-hour limit", quota.fiveHour, now)
                    UsageRow("Weekly · all models", quota.sevenDay, now)
                }
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    val ctx = contextFraction(contextTokens)
                    MeterHeader("Context", "${contextTokens / 1000}k of ${CONTEXT_WINDOW_TOKENS / 1000}k tokens", pct(ctx.toDouble()))
                    Bar(ctx, if (ctx > 0.8f) c.warnFill else c.fg)
                }
            }
        }
    }
}

/**
 * El anillo para opencode: no publica los límites de su plan, así que no hay porcentaje. Al pulsarlo se
 * pide al hub lo usado en las últimas 5 h y 7 días (de la base de opencode: todo su uso en este equipo).
 */
@Composable
fun RuntimeUsageRing(usage: (suspend () -> RuntimeUsage?)?, contextTokens: Long) {
    val c = Potion.colors
    var open by remember { mutableStateOf(false) }
    var loaded by remember { mutableStateOf<RuntimeUsage?>(null) }
    var failed by remember { mutableStateOf(false) }
    LaunchedEffect(open) {
        if (open && usage != null) {
            failed = false
            loaded = runCatching { usage() }.onFailure { failed = true }.getOrNull()
        }
    }
    Box {
        Box(
            Modifier.size(28.dp).clip(PotionShapes.pill)
                .clickable(role = Role.Button, onClickLabel = "Show OpenCode usage") { open = true }
                .semantics { contentDescription = "OpenCode usage" },
            contentAlignment = Alignment.Center,
        ) {
            Ring(contextFraction(contextTokens), c.fg, c.surface3)
        }
        ComposerMenu(open, { open = false }, width = 300.dp) {
            Column(Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Text("OpenCode usage", style = MaterialTheme.typography.titleSmall)
                Text(
                    "OpenCode doesn't share its plan limits, so this is what it has used on this computer, not a share of your plan.",
                    style = MaterialTheme.typography.bodySmall, color = c.muted,
                )
                val u = loaded
                when {
                    u != null -> {
                        MeterHeader("Last 5 hours", money(u.fiveHour.costUsd), tokens(u.fiveHour.tokens))
                        MeterHeader("Last 7 days", money(u.sevenDay.costUsd), tokens(u.sevenDay.tokens))
                    }
                    failed || usage == null -> Text("The hub couldn't read OpenCode's usage.", style = MaterialTheme.typography.bodySmall, color = c.muted)
                    else -> Text("Loading…", style = MaterialTheme.typography.bodySmall, color = c.muted)
                }
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    val ctx = contextFraction(contextTokens)
                    MeterHeader("Context", "${contextTokens / 1000}k of ${CONTEXT_WINDOW_TOKENS / 1000}k tokens", pct(ctx.toDouble()))
                    Bar(ctx, if (ctx > 0.8f) c.warnFill else c.fg)
                }
            }
        }
    }
}

private fun tokens(n: Long) = when {
    n >= 1_000_000 -> "${n / 100_000 / 10.0}M tokens"
    n >= 1_000 -> "${n / 1000}k tokens"
    else -> "$n tokens"
}

private fun money(usd: Double) = if (usd == 0.0) "No cost reported" else formatUsd(usd)

@Composable
private fun UsageRow(title: String, window: QuotaWindow?, now: Long) {
    val c = Potion.colors
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        if (window == null) {
            MeterHeader(title, "Not reported", "–")
        } else {
            MeterHeader(title, resetsIn(window.resetsAt, now), pct(window.utilization))
            Bar(window.utilization.toFloat(), if (window.utilization >= QUOTA_WARN) c.warnFill else c.fg)
        }
    }
}

@Composable
private fun MeterHeader(title: String, detail: String, value: String) {
    Row(verticalAlignment = Alignment.Bottom) {
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
            Text(detail, style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted)
        }
        Text(value, style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted)
    }
}

@Composable
private fun Bar(fraction: Float, color: Color) {
    Box(Modifier.fillMaxWidth().height(6.dp).clip(PotionShapes.pill).background(Potion.colors.surface3)) {
        Box(Modifier.fillMaxWidth(fraction.coerceIn(0f, 1f)).height(6.dp).clip(PotionShapes.pill).background(color))
    }
}

@Composable
private fun Ring(fraction: Float, value: Color, track: Color) {
    Canvas(Modifier.size(16.dp)) {
        val stroke = 2.4.dp.toPx()
        val inset = stroke / 2
        val arc = Size(size.width - stroke, size.height - stroke)
        drawArc(track, 0f, 360f, false, Offset(inset, inset), arc, style = Stroke(stroke))
        val f = fraction.coerceIn(0f, 1f)
        if (f > 0f) drawArc(value, -90f, 360f * f, false, Offset(inset, inset), arc, style = Stroke(stroke, cap = StrokeCap.Round))
    }
}

private fun pct(f: Double) = "${(f * 100).toInt()}%"
