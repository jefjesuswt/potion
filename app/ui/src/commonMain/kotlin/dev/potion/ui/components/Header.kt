package dev.potion.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion

/** Ancho máximo de una columna de lectura (chat, debate). El mismo que `kit::READING_WIDTH` en GPUI. */
val ReadingWidth = 860.dp

/**
 * Cabecera de pantalla: atrás, [leading] (mascota o icono), título, [subtitle] y acciones a la derecha.
 *
 * - Normal: atrás redondo, título grande en negrita y el subtítulo debajo.
 * - [compact] (chat, visor de evidencia): barra de 52 dp con atrás sin relleno, título pequeño, el
 *   subtítulo a su lado tras una "/" y una línea debajo.
 */
@Composable
fun ScreenHeader(
    title: String,
    onBack: (() -> Unit)?,
    modifier: Modifier = Modifier,
    compact: Boolean = false,
    backLabel: String = "Back",
    leading: (@Composable () -> Unit)? = null,
    subtitle: (@Composable () -> Unit)? = null,
    actions: @Composable RowScope.() -> Unit = {},
) {
    if (compact) CompactHeader(title, onBack, modifier, backLabel, leading, subtitle, actions)
    else Row(
        modifier.fillMaxWidth()
            .padding(horizontal = if (onBack == null) 24.dp else 16.dp, vertical = 12.dp)
            .heightIn(min = 44.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        onBack?.let { CircleButton(PotionIcons.Back, backLabel, it) }
        leading?.invoke()
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            subtitle?.invoke()
        }
        actions()
    }
}

@Composable
private fun CompactHeader(
    title: String,
    onBack: (() -> Unit)?,
    modifier: Modifier,
    backLabel: String,
    leading: (@Composable () -> Unit)?,
    subtitle: (@Composable () -> Unit)?,
    actions: @Composable RowScope.() -> Unit,
) {
    Column(modifier) {
        Row(
            Modifier.fillMaxWidth().height(52.dp).padding(horizontal = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (onBack != null) IconAction(PotionIcons.Back, backLabel, onBack, size = 44.dp, tint = Potion.colors.fg)
            if (leading != null) Box(Modifier.padding(start = if (onBack == null) 8.dp else 0.dp)) { leading() }
            // The title is measured first (unweighted): the subtitle is what shrinks on a narrow screen.
            // A blank title leaves the whole row to the subtitle (loose sessions: the runtime badge already names it).
            if (title.isNotBlank()) Text(title, style = MaterialTheme.typography.titleSmall, maxLines = 1)
            if (subtitle != null) {
                if (title.isNotBlank()) Text("/", color = Potion.colors.muted)
                Box(Modifier.weight(1f)) { subtitle() }
            } else Box(Modifier.weight(1f))
            actions()
        }
        HorizontalDivider(color = Potion.colors.border)
    }
}
