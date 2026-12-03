package dev.potion.ui.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.ConnectionState
import dev.potion.ui.components.ComposerMenu
import dev.potion.ui.components.MenuOption
import dev.potion.ui.components.Banner
import dev.potion.ui.components.CircleButton
import dev.potion.ui.components.Tone
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.SearchBox

/** Con conexión no se muestra nada: solo hace falta avisar cuando se pierde. */
val ConnectionState.isOffline: Boolean get() = this is ConnectionState.Disconnected || (this is ConnectionState.Connecting && attempt > 1)

/** Menú de "+": crear una persona, abrir una sesión suelta o abrir un debate en grupo (móvil y escritorio). */
@Composable
fun BoxScope.NewMenu(
    expanded: Boolean,
    canDebate: Boolean,
    onDismiss: () -> Unit,
    onNewPersona: () -> Unit,
    onNewDebate: () -> Unit,
    onNewLooseSession: () -> Unit = {},
) {
    ComposerMenu(expanded, onDismiss, width = 220.dp) {
        MenuOption("New session", icon = PotionIcons.Terminal, modifier = Modifier.testTag("loose_new")) { onDismiss(); onNewLooseSession() }
        MenuOption("New persona", icon = PotionIcons.User) { onDismiss(); onNewPersona() }
        MenuOption("New debate", icon = PotionIcons.Chat, enabled = canDebate) { onDismiss(); onNewDebate() }
    }
}

/** Cabecera del sidebar: búsqueda tipo píldora y "+" redondo, como en la portada móvil. */
@Composable
fun SidebarHeader(
    query: String,
    onQuery: (String) -> Unit,
    canDebate: Boolean,
    onNewPersona: () -> Unit,
    onNewDebate: () -> Unit,
    onNewLooseSession: () -> Unit = {},
) {
    var plusOpen by remember { mutableStateOf(false) }
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        SearchBox(query, onQuery, "Search personas, debates and sessions", Modifier.weight(1f))
        Box {
            CircleButton(PotionIcons.Plus, "New", { plusOpen = true }, size = 38.dp)
            NewMenu(plusOpen, canDebate, { plusOpen = false }, onNewPersona, onNewDebate, onNewLooseSession)
        }
    }
}

/** Aviso encima del chat cuando se pierde la conexión (prototipo: 6B, "banner no intrusivo"). */
@Composable
fun OfflineBanner(state: ConnectionState, onRetry: () -> Unit, modifier: Modifier = Modifier) {
    if (!state.isOffline) return
    val disc = state as? ConnectionState.Disconnected
    val detail = disc?.reason?.takeIf { it.isNotBlank() }?.let { " ($it)" } ?: ""
    val retry = disc?.let { "$detail Retrying in ${(it.retryInMs + 999) / 1000} s." } ?: " Reconnecting…"
    Banner(
        Tone.Err, modifier.widthIn(max = 720.dp), title = "Can't reach the hub.", text = retry.trim(), icon = PotionIcons.WifiOff,
        action = { SecondaryPill("Retry now", onRetry) },
    )
}
