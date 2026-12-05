package dev.potion.ui.sessions

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.data.LooseSessionRepository
import dev.potion.shared.protocol.LooseRuntime
import dev.potion.shared.protocol.LooseRuntimeInfo
import dev.potion.shared.protocol.LooseSession
import dev.potion.shared.protocol.NodeSummary
import dev.potion.ui.board.ago
import dev.potion.ui.components.Banner
import dev.potion.ui.components.EmptyState
import dev.potion.ui.components.IconAction
import dev.potion.ui.components.ListRow
import dev.potion.ui.components.LoadingBox
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.ReadingWidth
import dev.potion.ui.components.RowDensity
import dev.potion.ui.components.ScreenHeader
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.SegmentChip
import dev.potion.ui.components.Tone
import dev.potion.ui.theme.Potion
import kotlin.time.Clock

/**
 * Pantalla «Sessions» (estados 1 y 2 de docs/features/sesiones.md): lista sesiones locales de los
 * runtimes instalados, con filtros y recarga no bloqueante.
 */
@Composable
fun LooseSessionsScreen(
    repo: LooseSessionRepository,
    nodes: List<NodeSummary> = emptyList(),
    onOpen: (LooseSession) -> Unit,
    onBack: (() -> Unit)? = null,
    onNewSession: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    val scope = rememberCoroutineScope()
    val store = remember(repo, scope) { LooseSessionsStore(repo, scope) }
    val state by store.state.collectAsState()
    LaunchedEffect(store) { store.reload() }
    LooseSessionsContent(
        state = state,
        nodes = nodes,
        onFilter = store::selectFilter,
        onMachine = store::selectMachine,
        onReload = store::reload,
        onOpen = onOpen,
        onBack = onBack,
        onNewSession = onNewSession,
        modifier = modifier,
    )
}

@Composable
internal fun LooseSessionsContent(
    state: LooseSessionsUiState,
    nodes: List<NodeSummary> = emptyList(),
    onFilter: (LooseRuntime?) -> Unit,
    onMachine: (String?) -> Unit = {},
    onReload: () -> Unit,
    onOpen: (LooseSession) -> Unit,
    onBack: (() -> Unit)? = null,
    onNewSession: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
    now: Long = Clock.System.now().toEpochMilliseconds(),
) {
    val c = Potion.colors
    Column(modifier.fillMaxSize()) {
        ScreenHeader(
            title = "Sessions",
            onBack = onBack,
            actions = {
                IconAction(PotionIcons.Refresh, "Reload sessions", onReload, Modifier.testTag("loose_reload"))
                if (onNewSession != null) {
                    IconAction(PotionIcons.Plus, "New session", onNewSession, Modifier.testTag("loose_new_header"))
                }
            },
        )
        if (state.runtimes.isNotEmpty()) {
            RuntimeFilterStrip(state.runtimes, state.filter, onFilter)
        }
        MachineFilterStrip(nodes, state.machineFilter, onMachine)
        // opencode tarda: el indicador no bloquea los filtros ni la lista ya cargada.
        if (state.loading && state.sessions.isNotEmpty()) {
            LinearProgressIndicator(
                modifier = Modifier.fillMaxWidth().testTag("loose_loading"),
                color = c.primary,
                trackColor = c.surface2,
            )
        }
        state.error?.let { err ->
            Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), contentAlignment = Alignment.Center) {
                Banner(
                    Tone.Err,
                    modifier = Modifier.widthIn(max = ReadingWidth),
                    text = err,
                    action = { SecondaryPill("Retry", onReload) },
                )
            }
        }
        Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
            when {
                state.loading && state.sessions.isEmpty() -> {
                    LoadingBox(Modifier.fillMaxSize().testTag("loose_loading"), text = "Loading sessions…")
                }
                !state.loading && state.error == null && state.visibleSessions.isEmpty() -> {
                    EmptyState(
                        modifier = Modifier.testTag("empty_state"),
                        title = "No sessions found on this machine",
                        text = searchedPathsText(state.runtimes, state.filter),
                        actions = if ((state.filter != null || state.machineFilter != null) && state.sessions.isNotEmpty()) {
                            { SecondaryPill("Show all", { onFilter(null); onMachine(null) }) }
                        } else null,
                    )
                }
                else -> {
                    LazyColumn(
                        modifier = Modifier.widthIn(max = ReadingWidth).fillMaxSize(),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        items(state.visibleSessions, key = { "${it.runtime.wire}:${it.id}" }) { session ->
                            LooseSessionRow(session, nodes, ago(session.updatedAt, now)) { onOpen(session) }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun RuntimeFilterStrip(
    runtimes: List<LooseRuntimeInfo>,
    selected: LooseRuntime?,
    onSelect: (LooseRuntime?) -> Unit,
) {
    Row(
        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SegmentChip("All", selected = selected == null, modifier = Modifier.testTag("loose_filter_all")) { onSelect(null) }
        runtimes.distinctBy { it.runtime }.forEach { info ->
            SegmentChip(
                text = info.name,
                selected = selected == info.runtime,
                modifier = Modifier.testTag("loose_filter_${info.runtime.wire}"),
            ) { onSelect(info.runtime) }
        }
    }
}

@Composable
private fun LooseSessionRow(session: LooseSession, nodes: List<NodeSummary>, time: String, onClick: () -> Unit) {
    val c = Potion.colors
    val folder = shortFolder(session.projectDir)
    ListRow(
        onClick = onClick,
        modifier = Modifier.testTag("loose_session_row_${session.id}"),
        density = RowDensity.Normal,
        onClickLabel = "Open session",
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                session.title.ifBlank { "Untitled session" },
                modifier = Modifier.weight(1f),
                style = MaterialTheme.typography.titleSmall,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(time, Modifier.padding(start = 8.dp), style = MaterialTheme.typography.bodySmall, color = c.muted)
        }
        Row(
            Modifier.padding(top = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            LooseRuntimeBadge(session.runtime.wire)
            MachineBadge(session.nodeId, nodes)
            if (folder.isNotEmpty()) {
                Text(folder, style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}
