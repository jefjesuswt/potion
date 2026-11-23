package dev.potion.ui.components

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/** Botón principal: negro en claro, blanco en oscuro, en píldora (DIRECTION.md §4). */
@Composable
fun PrimaryPill(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    Button(
        onClick, modifier, enabled = enabled, shape = PotionShapes.pill,
        colors = ButtonDefaults.buttonColors(containerColor = Potion.colors.primary, contentColor = Potion.colors.onPrimary),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
    ) { Text(text, maxLines = 1, softWrap = false) }
}

/** Botón secundario: gris suave. */
@Composable
fun SecondaryPill(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    Button(
        onClick, modifier, enabled = enabled, shape = PotionShapes.pill,
        colors = ButtonDefaults.buttonColors(containerColor = Potion.colors.surface3, contentColor = Potion.colors.fg),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
    ) { Text(text) }
}

/** Botón redondo con icono (enviar / detener del compositor). */
@Composable
fun RoundIconButton(icon: ImageVector, description: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    FilledIconButton(
        onClick, modifier.size(36.dp), enabled = enabled,
        colors = IconButtonDefaults.filledIconButtonColors(
            containerColor = Potion.colors.primary, contentColor = Potion.colors.onPrimary,
            disabledContainerColor = Potion.colors.surface3, disabledContentColor = Potion.colors.muted,
        ),
    ) { Icon(icon, description, Modifier.size(18.dp)) }
}
