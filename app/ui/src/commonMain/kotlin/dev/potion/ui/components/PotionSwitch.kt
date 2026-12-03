package dev.potion.ui.components

import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import dev.potion.ui.theme.Potion

/**
 * Interruptor con los colores del tema. El de Material, apagado, se pierde sobre `surface2` (pista casi
 * blanca y rosada); este lleva pista `surface`, borde y pulgar `muted`, y encendido el color del texto.
 */
@Composable
fun PotionSwitch(checked: Boolean, onCheckedChange: (Boolean) -> Unit, modifier: Modifier = Modifier) {
    val c = Potion.colors
    Switch(
        checked, onCheckedChange, modifier,
        colors = SwitchDefaults.colors(
            checkedTrackColor = c.fg, checkedThumbColor = c.surface, checkedBorderColor = c.fg,
            uncheckedTrackColor = c.surface, uncheckedThumbColor = c.muted, uncheckedBorderColor = c.muted,
        ),
    )
}
