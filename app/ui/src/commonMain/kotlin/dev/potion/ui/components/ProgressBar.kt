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
import dev.potion.ui.theme.PotionShapes

/** Barra de progreso en píldora: [fraction] (0..1) del [color] sobre surface3. [minFraction]: lo mínimo que se ve. */
@Composable
fun ProgressBar(fraction: Float, color: Color, modifier: Modifier = Modifier, height: Dp = 6.dp, minFraction: Float = 0f) {
    Box(modifier.fillMaxWidth().height(height).clip(PotionShapes.pill).background(Potion.colors.surface3)) {
        Box(Modifier.fillMaxWidth(fraction.coerceIn(minFraction, 1f)).fillMaxHeight().clip(PotionShapes.pill).background(color))
    }
}
