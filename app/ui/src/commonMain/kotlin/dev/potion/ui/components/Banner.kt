package dev.potion.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/**
 * Aviso (banner) del color de su [Tone]: [icon], [title] en negrita, [text], más líneas en [content], una
 * [action] y, con [onDismiss], la ✕. Se anuncia al lector de pantalla. [compact]: nota de una línea
 * (texto pequeño, menos margen).
 */
@Composable
fun Banner(
    tone: Tone,
    modifier: Modifier = Modifier,
    title: String? = null,
    text: String? = null,
    icon: ImageVector? = null,
    compact: Boolean = false,
    action: (@Composable () -> Unit)? = null,
    onDismiss: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit = {},
) {
    val (bg, fg) = tone.colors()
    val type = MaterialTheme.typography
    val edge = action != null || onDismiss != null
    Row(
        modifier.fillMaxWidth().background(bg, if (compact) PotionShapes.sm else PotionShapes.md)
            .padding(start = if (compact) 12.dp else 14.dp, end = if (edge) 8.dp else if (compact) 12.dp else 14.dp, top = if (compact) 8.dp else 10.dp, bottom = if (compact) 8.dp else 10.dp)
            .semantics { liveRegion = LiveRegionMode.Polite },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        icon?.let { Icon(it, null, Modifier.size(18.dp), tint = fg) }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            title?.let { Text(it, style = type.titleSmall, color = fg) }
            text?.let { Text(it, style = if (compact) type.bodySmall else type.bodyMedium, color = if (title == null) fg else Potion.colors.fg) }
            content()
        }
        action?.invoke()
        onDismiss?.let { IconAction(PotionIcons.Close, "Dismiss", it, size = 38.dp, tint = Potion.colors.fg) }
    }
}
