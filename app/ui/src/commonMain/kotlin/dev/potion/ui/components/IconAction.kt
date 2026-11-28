package dev.potion.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/** Relleno de un [IconAction]: sin fondo (`Ghost`), gris (`Surface`, el botón redondo) o el primario. */
enum class IconFill { Ghost, Surface, Primary }

/**
 * Botón de solo icono (cerrar, editar, atrás, re-ejecutar…). Tamaños del contrato: 28 / 32 / 38 / 44; el
 * icono va a 14 / 16 / 18 / 20. `Ghost` es gris apagado; con [active] se marca (fondo surface3 y texto).
 */
@Composable
fun IconAction(
    icon: ImageVector,
    description: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    size: Dp = 32.dp,
    fill: IconFill = IconFill.Ghost,
    active: Boolean = false,
    enabled: Boolean = true,
    /** Color del icono; si no, el del relleno (Ghost: muted, o fg si [active]). */
    tint: Color = Color.Unspecified,
) {
    val c = Potion.colors
    val (bg, fg) = when (fill) {
        IconFill.Ghost -> (if (active) c.surface3 else Color.Transparent) to (if (active) c.fg else c.muted)
        IconFill.Surface -> c.surface2 to c.fg
        IconFill.Primary -> c.primary to c.onPrimary
    }
    Box(
        modifier.size(size).clip(CircleShape).background(bg)
            .clickable(enabled = enabled, role = Role.Button, onClickLabel = description, onClick = onClick)
            .alpha(if (enabled) 1f else 0.4f),
        contentAlignment = Alignment.Center,
    ) { Icon(icon, description, Modifier.size(iconSize(size)), tint = if (tint == Color.Unspecified) fg else tint) }
}

private fun iconSize(box: Dp): Dp = when {
    box <= 28.dp -> 14.dp
    box <= 32.dp -> 16.dp
    box < 40.dp -> 18.dp
    else -> 20.dp
}

/** Tesela de icono: caja redondeada de 36 dp con el icono a 18 (plan, archivo de evidencia). */
@Composable
fun IconTile(icon: ImageVector, modifier: Modifier = Modifier, tint: Color = Potion.colors.muted, background: Color = Potion.colors.surface2) {
    Box(modifier.size(36.dp).background(background, PotionShapes.sm), contentAlignment = Alignment.Center) {
        Icon(icon, null, Modifier.size(18.dp), tint = tint)
    }
}
