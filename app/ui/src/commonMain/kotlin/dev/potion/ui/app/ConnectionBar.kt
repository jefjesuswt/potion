package dev.potion.ui.app

import androidx.compose.foundation.background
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
import dev.potion.ui.chat.StatusDot
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/** Con conexión no se muestra nada: solo hace falta avisar cuando se pierde. */
val ConnectionState.isOffline: Boolean get() = this is ConnectionState.Disconnected || (this is ConnectionState.Connecting && attempt > 1)

/** Cabecera del sidebar: marca, y solo si hace falta, "Hub desconectado" y los permisos pendientes. */
@Composable
fun SidebarHeader(state: ConnectionState, pendingPermissions: Int) {
    val c = Potion.colors
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text("Potion", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
        if (state.isOffline) {
            Row(
                Modifier.background(c.errBg, PotionShapes.pill).padding(horizontal = 8.dp, vertical = 2.dp).semantics { liveRegion = LiveRegionMode.Polite },
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                StatusDot(c.err)
                Text("Hub desconectado", style = MaterialTheme.typography.labelMedium, color = c.err)
            }
        }
        if (pendingPermissions > 0) {
            Text(
                "$pendingPermissions permiso" + if (pendingPermissions > 1) "s" else "",
                style = MaterialTheme.typography.labelMedium, color = c.warn,
                modifier = Modifier.background(c.warnBg, PotionShapes.pill).padding(horizontal = 8.dp, vertical = 2.dp),
            )
        }
    }
}

/** Aviso encima del chat cuando se pierde la conexión (prototipo: 6B, "banner no intrusivo"). */
@Composable
fun OfflineBanner(state: ConnectionState, onRetry: () -> Unit, modifier: Modifier = Modifier) {
    if (!state.isOffline) return
    val c = Potion.colors
    val retry = (state as? ConnectionState.Disconnected)?.let { " Reintento en ${(it.retryInMs + 999) / 1000} s." } ?: " Reconectando…"
    Row(
        modifier.widthIn(max = 720.dp).fillMaxWidth().background(c.errBg, PotionShapes.md).padding(start = 14.dp, end = 8.dp, top = 8.dp, bottom = 8.dp)
            .semantics { liveRegion = LiveRegionMode.Polite },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(PotionIcons.WifiOff, null, Modifier.size(18.dp), tint = c.err)
        Text(
            androidx.compose.ui.text.buildAnnotatedString {
                pushStyle(androidx.compose.ui.text.SpanStyle(fontWeight = FontWeight.SemiBold)); append("Sin conexión con el hub."); pop()
                append(retry)
            },
            style = MaterialTheme.typography.bodyMedium, color = c.err, modifier = Modifier.weight(1f),
        )
        SecondaryPill("Reintentar ahora", onRetry)
    }
}
