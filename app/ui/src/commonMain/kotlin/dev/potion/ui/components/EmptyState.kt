package dev.potion.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion

/**
 * Estado vacío de una pantalla o un área grande: [title] y [text] centrados, y las [actions] debajo
 * ("No cards yet", "Pick a persona…"). Ocupa todo el sitio que le dan.
 */
@Composable
fun EmptyState(
    modifier: Modifier = Modifier,
    title: String? = null,
    text: String? = null,
    actions: (@Composable RowScope.() -> Unit)? = null,
) {
    Column(
        modifier.fillMaxSize().padding(32.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        title?.let { Text(it, style = MaterialTheme.typography.titleSmall, textAlign = TextAlign.Center) }
        text?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted, textAlign = TextAlign.Center) }
        actions?.let { Row(Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), content = it) }
    }
}

/** Vacío de una lista o una sección: una línea pequeña en `muted` ("No notes yet."). */
@Composable
fun EmptyHint(text: String, modifier: Modifier = Modifier) =
    Text(text, modifier, style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted)

/** Cargando: el indicador centrado en el sitio que le dan y, si hay, [text] debajo. */
@Composable
fun LoadingBox(modifier: Modifier = Modifier, text: String? = null) {
    Box(modifier, contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
            CircularProgressIndicator()
            text?.let { EmptyHint(it) }
        }
    }
}
