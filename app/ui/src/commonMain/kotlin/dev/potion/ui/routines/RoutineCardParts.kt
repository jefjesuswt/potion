package dev.potion.ui.routines

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.RoutineRunStatus
import dev.potion.ui.components.PillSize
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.monoFamily

/** Título de sección de la tarjeta: icono y etiqueta apagada. */
@Composable
internal fun CardSectionTitle(icon: ImageVector, title: String) {
    val c = Potion.colors
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Icon(icon, null, Modifier.size(14.dp), tint = c.muted)
        Text(title, style = MaterialTheme.typography.labelMedium, color = c.muted)
    }
}

/** Bloque en `surface3` con su título y líneas (Schedule, Trigger). */
@Composable
internal fun CardBlock(icon: ImageVector, title: String, modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Column(
        modifier.clip(RoundedCornerShape(10.dp)).background(Potion.colors.surface3).padding(10.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        CardSectionTitle(icon, title)
        content()
    }
}

/** Una línea de bloque: normal, apagada o monoespaciada. */
@Composable
internal fun BlockLine(text: String, muted: Boolean = false, mono: Boolean = false, color: androidx.compose.ui.graphics.Color? = null) {
    val c = Potion.colors
    Text(
        text,
        style = MaterialTheme.typography.bodySmall,
        color = color ?: if (muted || mono) c.muted else c.fg,
        fontFamily = if (mono) monoFamily() else null,
    )
}

/** Chip de un comando permitido, en monoespaciada. */
@Composable
internal fun CommandChip(cmd: String) {
    val c = Potion.colors
    Text(
        cmd,
        Modifier.clip(RoundedCornerShape(6.dp)).background(c.surface3).padding(horizontal = 8.dp, vertical = 3.dp),
        style = MaterialTheme.typography.bodySmall,
        fontFamily = monoFamily(),
        color = c.fg,
    )
}

/** Etiqueta de acceso. La neutra lleva fondo `surface3`: la pastilla neutra se perdía sobre la tarjeta. */
@Composable
internal fun AccessTag(text: String, tone: Tone) {
    if (tone != Tone.Neutral) return StatusPill(text, tone, size = PillSize.Small)
    val c = Potion.colors
    Text(
        text,
        Modifier.clip(RoundedCornerShape(6.dp)).background(c.surface3).padding(horizontal = 8.dp, vertical = 3.dp),
        style = MaterialTheme.typography.bodySmall,
        color = c.fg,
    )
}

/** Las 10 últimas corridas en barritas, la más reciente a la derecha. Lee el estado de la última en voz alta. */
@Composable
internal fun RecentBars(recent: List<RoutineRunStatus>, modifier: Modifier = Modifier) {
    val c = Potion.colors
    val last = recent.firstOrNull()?.let { "Last run: ${runStatusLabel(it)}" } ?: "No runs yet"
    Row(modifier.semantics { contentDescription = last }, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
        (9 downTo 0).forEach { i ->
            val color = when (recent.getOrNull(i)) {
                RoutineRunStatus.Success -> c.ok
                RoutineRunStatus.Error -> c.err
                RoutineRunStatus.Running -> c.info
                null -> c.border
                else -> c.muted
            }
            Box(Modifier.width(6.dp).height(16.dp).clip(RoundedCornerShape(2.dp)).background(color))
        }
    }
}
