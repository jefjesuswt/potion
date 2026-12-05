package dev.potion.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/**
 * Cómo se ve un [SegmentChip]:
 * - `Primary`: la elegida en el color primario; las demás, surface2 (filtros, pestañas).
 * - `Soft`: la elegida en surface3; las demás, surface2 con el texto apagado (personas de un debate).
 * - `Outline`: con borde; la elegida en surface3 y las demás sobre surface (selector de persona en ajustes).
 */
enum class SegmentStyle { Primary, Soft, Outline }

/**
 * Opción de un grupo segmentado (prototipo: `.seg`). Con [leading] (mascota o icono) el texto va un punto
 * más grande; [trailing] va tras el texto (número de orden, contador).
 */
@Composable
fun SegmentChip(
    text: String,
    selected: Boolean,
    modifier: Modifier = Modifier,
    style: SegmentStyle = SegmentStyle.Primary,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null,
    role: Role = Role.Tab,
    onClickLabel: String? = null,
    onClick: () -> Unit,
) {
    val c = Potion.colors
    val (bg, fg) = when (style) {
        SegmentStyle.Primary -> if (selected) c.primary to c.onPrimary else c.surface2 to c.fg
        SegmentStyle.Soft -> if (selected) c.surface3 to c.fg else c.surface2 to c.muted
        SegmentStyle.Outline -> if (selected) c.surface3 to c.fg else c.surface to c.muted
    }
    val border: Color? = if (style == SegmentStyle.Outline) (if (selected) c.fg.copy(alpha = 0.3f) else c.border) else null
    Row(
        modifier.clip(PotionShapes.pill).background(bg)
            .then(if (border != null) Modifier.border(1.dp, border, PotionShapes.pill) else Modifier)
            .clickable(role = role, onClickLabel = onClickLabel, onClick = onClick)
            .semantics { this.selected = selected }
            .padding(
                start = if (leading != null) 6.dp else 14.dp, end = if (trailing != null) 6.dp else 14.dp,
                top = if (leading != null) 5.dp else 7.dp, bottom = if (leading != null) 5.dp else 7.dp,
            ),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        leading?.invoke()
        Text(text, style = if (leading != null) MaterialTheme.typography.labelLarge else MaterialTheme.typography.labelMedium, color = fg, maxLines = 1)
        trailing?.invoke()
    }
}
