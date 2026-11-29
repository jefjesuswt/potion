package dev.potion.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionColors
import dev.potion.ui.theme.PotionShapes

/** Color de pista para [ProgressBar] que contrasta sobre `surface`, `surface2` y `surface3` (fila resaltada). */
fun progressTrackColor(colors: PotionColors): Color =
    colors.fg.copy(alpha = if (colors.isDark) 0.16f else 0.14f)

/** Barra de progreso en píldora: [fraction] (0..1) del [color] sobre una pista translúcida. [minFraction]: lo mínimo que se ve. */
@Composable
fun ProgressBar(
    fraction: Float,
    color: Color,
    modifier: Modifier = Modifier,
    height: Dp = 6.dp,
    minFraction: Float = 0f,
    trackColor: Color = progressTrackColor(Potion.colors),
) {
    Box(modifier.fillMaxWidth().height(height).clip(PotionShapes.pill).background(trackColor)) {
        Box(Modifier.fillMaxWidth(fraction.coerceIn(minFraction, 1f)).fillMaxHeight().clip(PotionShapes.pill).background(color))
    }
}
