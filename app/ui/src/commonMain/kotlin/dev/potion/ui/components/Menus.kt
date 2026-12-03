package dev.potion.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.foundation.layout.heightIn
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.runtime.remember
import androidx.compose.ui.unit.dp
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Surface
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntRect
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupPositionProvider
import androidx.compose.ui.window.PopupProperties
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

// Los menús de la app (pie del compositor, mover una tarjeta, cambiar de sesión…), con el aspecto de los
// de Claude Code: caja redondeada, título pequeño y opciones con su explicación debajo y la marca a la derecha.

/**
 * Un menú desplegable con el estilo de los del compositor, alineado al borde derecho de su botón.
 * El pie va a la derecha: al elegir otro modelo el botón cambia de ancho pero su borde derecho no se
 * mueve, así que el menú no salta de lado mientras se cierra (anclado a la izquierda, sí saltaba).
 * Con [maxHeight] no pasa de ahí y se desplaza: para listas largas. Cada vez que se abre empieza arriba.
 *
 * Es un Popup propio y no un DropdownMenu: el de Material deja 48 dp libres hasta el borde de la
 * ventana, y en el móvil el pie está más cerca, así que el menú no cabía pegado a su etiqueta y se iba
 * muy por encima. [AnchoredMenuPosition] lo pega a la etiqueta (debajo si cabe; si no, encima).
 */
@Composable
fun BoxScope.ComposerMenu(open: Boolean, onDismiss: () -> Unit, width: Dp = 280.dp, maxHeight: Dp = Dp.Unspecified, content: @Composable ColumnScope.() -> Unit) {
    if (!open) return
    val c = Potion.colors
    val density = LocalDensity.current
    val position = remember(density) { with(density) { AnchoredMenuPosition(gap = 4.dp.roundToPx(), margin = 8.dp.roundToPx()) } }
    Box(Modifier.matchParentSize()) {
        Popup(popupPositionProvider = position, onDismissRequest = onDismiss, properties = PopupProperties(focusable = true)) {
            Surface(shape = PotionShapes.md, color = c.surface2, border = BorderStroke(1.dp, c.border), shadowElevation = 8.dp) {
                Column(
                    // El menú va en su propia ventana: sin esto, sus tags no llegan a uiautomator.
                    Modifier.exposeTestTags().width(width).heightIn(max = maxHeight).verticalScroll(rememberScrollState())
                        .padding(horizontal = 6.dp, vertical = 8.dp),
                    content = content,
                )
            }
        }
    }
}

/** Pega el menú al borde derecho de su ancla, debajo si cabe y si no encima, sin salirse de la ventana. */
class AnchoredMenuPosition(private val gap: Int, private val margin: Int) : PopupPositionProvider {
    override fun calculatePosition(anchorBounds: IntRect, windowSize: IntSize, layoutDirection: LayoutDirection, popupContentSize: IntSize): IntOffset {
        val h = popupContentSize.height
        val x = (anchorBounds.right - popupContentSize.width).coerceIn(margin, (windowSize.width - popupContentSize.width - margin).coerceAtLeast(margin))
        val below = anchorBounds.bottom + gap
        val above = anchorBounds.top - gap - h
        val y = when {
            below + h <= windowSize.height - margin -> below
            above >= margin -> above
            else -> (windowSize.height - margin - h).coerceAtLeast(margin)
        }
        return IntOffset(x, y)
    }
}

@Composable
fun MenuTitle(text: String, onBack: (() -> Unit)? = null) {
    Row(
        Modifier.fillMaxWidth().clip(PotionShapes.xs)
            .then(if (onBack != null) Modifier.clickable(role = Role.Button, onClickLabel = "Back", onClick = onBack) else Modifier)
            .padding(horizontal = 10.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (onBack != null) Icon(PotionIcons.Back, null, Modifier.padding(end = 6.dp).size(12.dp), tint = Potion.colors.muted)
        Text(text, style = MaterialTheme.typography.labelMedium, color = Potion.colors.muted)
    }
}

/**
 * Una opción: etiqueta, explicación opcional, una etiqueta a la derecha (`tag`), y la marca si está
 * elegida. Con [submenu] lleva "›" y el valor actual en vez de la marca. Al inicio, [icon] o [leading]
 * (p. ej. una mascota); al final, si no está elegida, [trailingIcon] (con [trailingDescription]).
 */
@Composable
fun MenuOption(
    label: String,
    selected: Boolean = false,
    description: String? = null,
    tag: String? = null,
    submenu: String? = null,
    enabled: Boolean = true,
    icon: ImageVector? = null,
    leading: (@Composable () -> Unit)? = null,
    trailingIcon: ImageVector? = null,
    trailingDescription: String? = null,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val c = Potion.colors
    // Al abrir el menú, la elegida se desplaza a la vista (sin bajar a mano hasta ella).
    val visible = remember { BringIntoViewRequester() }
    // Espera al primer frame: antes de medir no hay posición a la que desplazarse.
    LaunchedEffect(selected) { if (selected) { withFrameNanos { }; visible.bringIntoView() } }
    Row(
        modifier.bringIntoViewRequester(visible).fillMaxWidth().clip(PotionShapes.xs).clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .alpha(if (enabled) 1f else 0.4f).padding(horizontal = 10.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(if (icon != null || leading != null) 10.dp else 8.dp),
    ) {
        icon?.let { Icon(it, null, Modifier.size(16.dp), tint = c.fg) }
        leading?.invoke()
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    label, style = MaterialTheme.typography.bodyMedium, fontWeight = if (selected) FontWeight.Medium else FontWeight.Normal, color = c.fg,
                    maxLines = 1, overflow = TextOverflow.Ellipsis,
                )
                tag?.let { Text(it, style = MaterialTheme.typography.labelSmall, color = c.muted) }
            }
            description?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.muted) }
        }
        when {
            submenu != null -> {
                Text(submenu, style = MaterialTheme.typography.bodyMedium, color = c.muted)
                Icon(PotionIcons.ChevronRight, null, Modifier.size(14.dp), tint = c.muted)
            }
            selected -> Icon(PotionIcons.Check, "Selected", Modifier.size(16.dp), tint = c.fg)
            trailingIcon != null -> Icon(trailingIcon, trailingDescription, Modifier.size(14.dp), tint = c.muted)
            else -> Spacer(Modifier.size(16.dp))
        }
    }
}

@Composable
fun MenuDivider() = androidx.compose.material3.HorizontalDivider(Modifier.padding(vertical = 4.dp), color = Potion.colors.border)
