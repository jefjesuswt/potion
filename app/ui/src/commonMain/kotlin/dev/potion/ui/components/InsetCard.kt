package dev.potion.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/**
 * Tarjeta interior: una caja de color (surface / surface2 / surface3) con radio, borde opcional y padding,
 * a todo lo ancho. Con [onClick] se puede tocar; con [selected] pasa a surface3. [GroupCard] es su caso
 * por defecto (surface, 20 dp, 16 de padding).
 */
@Composable
fun InsetCard(
    modifier: Modifier = Modifier,
    color: Color = Potion.colors.surface2,
    shape: Shape = PotionShapes.md,
    border: Color? = null,
    padding: PaddingValues = PaddingValues(12.dp),
    spacing: Dp = 0.dp,
    selected: Boolean = false,
    onClickLabel: String? = null,
    onClick: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(
        modifier.fillMaxWidth().clip(shape).background(if (selected) Potion.colors.surface3 else color)
            .then(if (border != null) Modifier.border(1.dp, border, shape) else Modifier)
            .then(if (onClick != null) Modifier.clickable(role = Role.Button, onClickLabel = onClickLabel, onClick = onClick) else Modifier)
            .padding(padding),
        verticalArrangement = Arrangement.spacedBy(spacing), content = content,
    )
}
