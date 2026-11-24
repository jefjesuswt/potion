package dev.potion.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.LocalContentColor
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/**
 * Diálogo de la app (prototipo: `.dialog`): superficie con radio grande, título, contenido que
 * ocupa el alto disponible y una fila de acciones a la derecha. En el móvil ocupa casi toda la pantalla.
 */
@Composable
fun PotionDialog(
    title: String,
    onDismiss: () -> Unit,
    actions: @Composable RowScope.() -> Unit,
    titleAction: (@Composable () -> Unit)? = null,
    content: @Composable (Modifier) -> Unit,
) {
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        // El diálogo es otra ventana: sin esto, el texto sin color explícito sale negro sobre la superficie oscura.
        BoxWithConstraints {
            val w = (maxWidth - 32.dp).coerceAtMost(600.dp)
            val h = (maxHeight - 64.dp).coerceAtMost(640.dp)
            CompositionLocalProvider(LocalContentColor provides Potion.colors.fg) { Column(
                Modifier.width(w).height(h).background(Potion.colors.surface, PotionShapes.xl).padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(title, style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                    titleAction?.invoke()
                }
                content(Modifier.weight(1f).fillMaxWidth())
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End), verticalAlignment = Alignment.CenterVertically) {
                    actions()
                }
            } }
        }
    }
}
