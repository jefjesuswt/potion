package dev.potion.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/**
 * Densidad de una [ListRow]: padding, hueco entre piezas y tipografía del título y el subtítulo.
 * - `Compact`: sidebar, navegación de ajustes, pasos de un gate (10×8).
 * - `Normal`: listas dentro de un diálogo o un panel (14×10).
 * - `Media`: portada del móvil, con mascota grande (16×10, título titleSmall).
 */
enum class RowDensity(val horizontal: Dp, val vertical: Dp, val gap: Dp) {
    Compact(10.dp, 8.dp, 10.dp),
    Normal(14.dp, 10.dp, 10.dp),
    Media(16.dp, 10.dp, 14.dp),
}

/**
 * Fila de lista: [leading] (mascota o icono), el cuerpo y [trailing]. Seleccionada, fondo surface3; si no,
 * [color] (transparente). [indent] se suma al margen de inicio (filas hijas). [contentPadding] sustituye al
 * de la densidad cuando la fila va dentro de algo con su propio margen.
 */
@Composable
fun ListRow(
    onClick: (() -> Unit)?,
    modifier: Modifier = Modifier,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable RowScope.() -> Unit)? = null,
    selected: Boolean = false,
    density: RowDensity = RowDensity.Compact,
    indent: Dp = 0.dp,
    color: Color = Color.Transparent,
    shape: Shape = PotionShapes.sm,
    role: Role = Role.Button,
    onClickLabel: String? = null,
    contentPadding: PaddingValues? = null,
    body: @Composable ColumnScope.() -> Unit,
) {
    val pad = contentPadding ?: PaddingValues(start = density.horizontal + indent, end = density.horizontal, top = density.vertical, bottom = density.vertical)
    Row(
        modifier.fillMaxWidth().clip(shape)
            .background(if (selected) Potion.colors.surface3 else color, shape)
            .then(if (onClick != null) Modifier.clickable(role = role, onClickLabel = onClickLabel, onClick = onClick) else Modifier)
            .padding(pad),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(density.gap),
    ) {
        leading?.invoke()
        Column(Modifier.weight(1f), content = body)
        trailing?.invoke(this)
    }
}

/**
 * La [ListRow] de siempre: [title] y [subtitle] (en [subtitleColor]) de una línea; [meta] (la hora) a la
 * derecha del título.
 */
@Composable
fun ListRow(
    title: String,
    onClick: (() -> Unit)?,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    subtitleColor: Color = Potion.colors.muted,
    titleColor: Color = Color.Unspecified,
    titleStyle: TextStyle? = null,
    meta: String? = null,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable RowScope.() -> Unit)? = null,
    selected: Boolean = false,
    density: RowDensity = RowDensity.Compact,
    indent: Dp = 0.dp,
    color: Color = Color.Transparent,
    shape: Shape = PotionShapes.sm,
    role: Role = Role.Button,
    onClickLabel: String? = null,
    contentPadding: PaddingValues? = null,
) {
    val type = MaterialTheme.typography
    val media = density == RowDensity.Media
    ListRow(onClick, modifier, leading, trailing, selected, density, indent, color, shape, role, onClickLabel, contentPadding) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                title, Modifier.weight(1f), style = titleStyle ?: if (media) type.titleSmall else type.bodyMedium,
                color = titleColor, maxLines = 1, overflow = TextOverflow.Ellipsis,
            )
            meta?.let { Text(it, Modifier.padding(start = 8.dp), style = type.bodySmall, color = Potion.colors.muted) }
        }
        subtitle?.let {
            Text(it, style = if (media) type.bodyMedium else type.bodySmall, color = subtitleColor, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}
