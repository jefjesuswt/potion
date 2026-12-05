package dev.potion.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.SearchControlAction
import dev.potion.shared.protocol.SearchServiceState
import dev.potion.shared.protocol.SearchStatus
import dev.potion.ui.components.EmptyHint
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.SettingRow
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import dev.potion.ui.theme.Potion
import kotlinx.coroutines.launch

/** Cómo leer y controlar SearXNG a través del hub. */
class SearchServiceAccess(
    val status: suspend () -> SearchStatus,
    val control: suspend (SearchControlAction) -> SearchStatus,
)

/** Lo que muestra la fila de SearXNG (estados 1, 2, 3 y 6 de docs/features/servicios-locales.md). */
data class SearchRowView(
    val pill: String,
    val tone: Tone,
    val url: String? = null,
    val note: String? = null,
    val actions: List<SearchControlAction> = emptyList(),
)

fun searchRowView(connected: Boolean, status: SearchStatus?): SearchRowView? = when {
    !connected -> SearchRowView("Unknown", Tone.Neutral, note = "Connect to the hub to inspect SearXNG.")
    status == null -> null
    status.state == SearchServiceState.Running ->
        SearchRowView("Running", Tone.Ok, url = status.url, actions = listOf(SearchControlAction.Restart, SearchControlAction.Stop))
    status.state == SearchServiceState.Stopped ->
        SearchRowView("Stopped", Tone.Neutral, url = status.url, actions = listOf(SearchControlAction.Start))
    else -> SearchRowView("Not installed", Tone.Neutral, note = "Run SearXNG with Podman as `searxng`")
}

@Composable
fun SearchServiceRow(access: SearchServiceAccess, connected: Boolean) {
    var status by remember { mutableStateOf<SearchStatus?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(connected) {
        if (connected) runCatching { access.status() }.onSuccess { status = it }.onFailure { error = it.message }
    }
    fun run(action: SearchControlAction) = scope.launch {
        busy = true
        error = null
        runCatching { access.control(action) }.onSuccess { status = it }.onFailure { error = it.message ?: "Couldn't ${action.label().lowercase()} SearXNG." }
        busy = false
    }
    val view = searchRowView(connected, status)
    SettingRow("SearXNG") {
        view?.let { StatusPill(it.pill, it.tone) }
    }
    view?.url?.let { Text(it, Modifier.testTag("service_search_url"), style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted) }
    view?.note?.let { EmptyHint(it, Modifier.testTag("service_search_note")) }
    if (view != null && view.actions.isNotEmpty()) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            view.actions.forEach { a ->
                val tag = Modifier.testTag("service_search_${a.name.lowercase()}")
                if (a == SearchControlAction.Start) PrimaryPill(a.label(), { run(a) }, tag, enabled = !busy)
                else SecondaryPill(a.label(), { run(a) }, tag, enabled = !busy)
            }
        }
    }
    error?.let { Text(it, Modifier.testTag("services_error"), style = MaterialTheme.typography.bodyMedium, color = Potion.colors.err) }
}

private fun SearchControlAction.label() = when (this) {
    SearchControlAction.Start -> "Start"
    SearchControlAction.Stop -> "Stop"
    SearchControlAction.Restart -> "Restart"
}
