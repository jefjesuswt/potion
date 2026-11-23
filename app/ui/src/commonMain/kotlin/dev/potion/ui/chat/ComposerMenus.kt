package dev.potion.ui.chat

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

// Menús del pie del compositor, con el aspecto de los de Claude Code: caja redondeada, título pequeño
// y opciones con su explicación debajo y la marca a la derecha.

/**
 * Un menú desplegable con el estilo de los del compositor, alineado al borde derecho de su botón.
 * El pie va a la derecha: al elegir otro modelo el botón cambia de ancho pero su borde derecho no se
 * mueve, así que el menú no salta de lado mientras se cierra (anclado a la izquierda, sí saltaba).
 */
@Composable
fun BoxScope.ComposerMenu(open: Boolean, onDismiss: () -> Unit, width: Dp = 280.dp, content: @Composable ColumnScope.() -> Unit) {
    val c = Potion.colors
    Box(Modifier.matchParentSize()) {
        Box(Modifier.align(Alignment.CenterEnd).width(0.dp).fillMaxHeight()) {
            DropdownMenu(
                open, onDismiss, offset = DpOffset(-width, 0.dp),
                shape = PotionShapes.md, containerColor = c.surface2, border = BorderStroke(1.dp, c.border),
                shadowElevation = 8.dp, tonalElevation = 0.dp,
            ) {
                Column(Modifier.width(width).padding(horizontal = 6.dp, vertical = 2.dp), content = content)
            }
        }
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
 * elegida. Con [submenu] lleva "›" y el valor actual en vez de la marca.
 */
@Composable
fun MenuOption(
    label: String,
    selected: Boolean = false,
    description: String? = null,
    tag: String? = null,
    submenu: String? = null,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    val c = Potion.colors
    Row(
        Modifier.fillMaxWidth().clip(PotionShapes.xs).clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .alpha(if (enabled) 1f else 0.4f).padding(horizontal = 10.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(label, style = MaterialTheme.typography.bodyMedium, fontWeight = if (selected) FontWeight.Medium else FontWeight.Normal, color = c.fg)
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
            else -> Spacer(Modifier.size(16.dp))
        }
    }
}

@Composable
fun MenuDivider() = androidx.compose.material3.HorizontalDivider(Modifier.padding(vertical = 4.dp), color = Potion.colors.border)
