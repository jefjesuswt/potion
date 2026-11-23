package dev.potion.ui.app

import androidx.compose.foundation.background
import androidx.compose.material3.IconButton
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.ConnectionState
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.SearchBox
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/** Con conexión no se muestra nada: solo hace falta avisar cuando se pierde. */
val ConnectionState.isOffline: Boolean get() = this is ConnectionState.Disconnected || (this is ConnectionState.Connecting && attempt > 1)

/** Cabecera del sidebar: la búsqueda de personas y sesiones y "+" para una persona nueva. */
@Composable
fun SidebarHeader(query: String, onQuery: (String) -> Unit, onNewPersona: () -> Unit) {
    val c = Potion.colors
    Row(
        Modifier.fillMaxWidth().padding(start = 12.dp, end = 6.dp, top = 12.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        SearchBox(query, onQuery, "Search personas and sessions", Modifier.weight(1f))
        IconButton(onNewPersona, Modifier.size(36.dp)) { Icon(PotionIcons.Plus, "New persona", Modifier.size(20.dp), tint = c.muted) }
    }
}

/** Aviso encima del chat cuando se pierde la conexión (prototipo: 6B, "banner no intrusivo"). */
@Composable
fun OfflineBanner(state: ConnectionState, onRetry: () -> Unit, modifier: Modifier = Modifier) {
    if (!state.isOffline) return
    val c = Potion.colors
    val retry = (state as? ConnectionState.Disconnected)?.let { " Retrying in ${(it.retryInMs + 999) / 1000} s." } ?: " Reconnecting…"
    Row(
        modifier.widthIn(max = 720.dp).fillMaxWidth().background(c.errBg, PotionShapes.md).padding(start = 14.dp, end = 8.dp, top = 8.dp, bottom = 8.dp)
            .semantics { liveRegion = LiveRegionMode.Polite },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(PotionIcons.WifiOff, null, Modifier.size(18.dp), tint = c.err)
        Text(
            androidx.compose.ui.text.buildAnnotatedString {
                pushStyle(androidx.compose.ui.text.SpanStyle(fontWeight = FontWeight.SemiBold)); append("Can't reach the hub."); pop()
                append(retry)
            },
            style = MaterialTheme.typography.bodyMedium, color = c.err, modifier = Modifier.weight(1f),
        )
        SecondaryPill("Retry now", onRetry)
    }
}
