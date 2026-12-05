package dev.potion.ui.sessions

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
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.data.LooseSessionRepository
import dev.potion.shared.protocol.LooseContinueMode
import dev.potion.shared.protocol.LooseHistory
import dev.potion.shared.protocol.LooseSession
import dev.potion.shared.protocol.NodeSummary
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.chat.TranscriptRow
import dev.potion.ui.components.Banner
import dev.potion.ui.components.EmptyHint
import dev.potion.ui.components.LoadingBox
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.ReadingWidth
import dev.potion.ui.components.ScreenHeader
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.Tone
import dev.potion.ui.theme.Potion
import kotlinx.coroutines.launch

/**
 * Vista de lectura de una sesión suelta (estados 3, 4 y 5 de docs/features/sesiones.md):
 * historial en solo lectura con el mismo render del chat y pie para continuar en copia o en el sitio.
 */
@Composable
fun LooseReadScreen(
    session: LooseSession,
    repo: LooseSessionRepository,
    onContinued: (SessionSummary) -> Unit,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    nodes: List<NodeSummary> = emptyList(),
) {
    val machine = machineOf(session.nodeId, nodes)
    val scope = rememberCoroutineScope()
    var history by remember(session.runtime, session.id) { mutableStateOf<LooseHistory?>(null) }
    var loadError by remember(session.runtime, session.id) { mutableStateOf<String?>(null) }
    var reloadKey by remember(session.runtime, session.id) { mutableIntStateOf(0) }
    var continuing by remember(session.runtime, session.id) { mutableStateOf(false) }
    var continueError by remember(session.runtime, session.id) { mutableStateOf<String?>(null) }
    var justRead by remember(session.runtime, session.id) { mutableStateOf(false) }

    LaunchedEffect(session.runtime, session.id, reloadKey) {
        loadError = null
        try {
            history = repo.history(session.runtime, session.id, nodeId = session.nodeId)
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Throwable) {
            loadError = e.message ?: "Failed to load session history."
        }
    }

    fun triggerContinue(mode: LooseContinueMode) {
        if (continuing) return
        continuing = true
        continueError = null
        scope.launch {
            try {
                val created = repo.continueSession(session.runtime, session.id, mode, nodeId = session.nodeId)
                onContinued(created)
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Throwable) {
                continueError = e.message ?: "Could not continue this session."
            } finally {
                continuing = false
            }
        }
    }

    val folder = shortFolder(session.projectDir).ifEmpty { "No environment" }
    Column(modifier.fillMaxSize()) {
        ScreenHeader(
            title = folder,
            onBack = onBack,
            compact = true,
            leading = {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    LooseRuntimeBadge(session.runtime.wire)
                    MachineBadge(session.nodeId, nodes)
                }
            },
            subtitle = session.title.takeIf { it.isNotBlank() }?.let { title ->
                { Text(title, color = Potion.colors.muted, maxLines = 1, overflow = TextOverflow.Ellipsis) }
            },
        )
        Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
            val loaded = history
            when {
                loadError != null -> Box(Modifier.fillMaxSize().padding(20.dp), contentAlignment = Alignment.TopCenter) {
                    Banner(
                        Tone.Err,
                        modifier = Modifier.widthIn(max = ReadingWidth),
                        text = loadError,
                        action = { SecondaryPill("Retry", { reloadKey++ }) },
                    )
                }
                loaded == null -> LoadingBox(Modifier.fillMaxSize(), text = "Loading history…")
                else -> {
                    val entries = remember(loaded) { looseHistoryEntries(loaded) }
                    LazyColumn(
                        modifier = Modifier.widthIn(max = ReadingWidth).fillMaxSize(),
                        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        if (loaded.partial == true) {
                            item(key = "partial") {
                                Banner(
                                    Tone.Info,
                                    modifier = Modifier.testTag("loose_partial_notice"),
                                    compact = true,
                                    text = "Preview only: full history is not available for ${runtimeDisplayName(session.runtime.wire)}.",
                                )
                            }
                        }
                        if (entries.isEmpty()) {
                            item(key = "empty") { EmptyHint("No messages in this session yet.") }
                        }
                        items(entries, key = { it.key }) { entry ->
                            when (entry) {
                                is LooseReadEntry.Chat -> TranscriptRow(entry.item)
                                is LooseReadEntry.SystemNote -> Banner(Tone.Neutral, compact = true, text = entry.text)
                            }
                        }
                    }
                }
            }
        }
        HorizontalDivider(color = Potion.colors.border)
        if (!machine.online) {
            Box(Modifier.fillMaxWidth().padding(16.dp), contentAlignment = Alignment.Center) {
                Banner(Tone.Warn, modifier = Modifier.widthIn(max = 720.dp).testTag("loose_offline_note"), compact = true, text = offlineComposerText(machine.name))
            }
        } else LooseReadFooter(
            session = session,
            continuing = continuing,
            error = continueError,
            justRead = justRead,
            onContinueFork = { triggerContinue(LooseContinueMode.Fork) },
            onContinueHere = { triggerContinue(LooseContinueMode.Here) },
            onJustRead = { justRead = true },
            onReopenContinue = { justRead = false },
        )
    }
}

@Composable
private fun LooseReadFooter(
    session: LooseSession,
    continuing: Boolean,
    error: String?,
    justRead: Boolean,
    onContinueFork: () -> Unit,
    onContinueHere: () -> Unit,
    onJustRead: () -> Unit,
    onReopenContinue: () -> Unit,
) {
    val c = Potion.colors
    Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), contentAlignment = Alignment.Center) {
        Column(
            Modifier.widthIn(max = 720.dp).fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            error?.let { Banner(Tone.Err, compact = true, text = it) }
            when {
                session.canFork -> {
                    PrimaryPill(
                        text = if (continuing) "Creating copy…" else "Continue in a copy",
                        onClick = onContinueFork,
                        modifier = Modifier.fillMaxWidth().testTag("loose_continue_fork"),
                        enabled = !continuing,
                    )
                    Text(
                        "The original stays as it is; you can keep using it in its app.",
                        style = MaterialTheme.typography.bodySmall,
                        color = c.muted,
                        textAlign = TextAlign.Center,
                    )
                }
                justRead -> {
                    Row(
                        Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("Read-only mode", style = MaterialTheme.typography.bodySmall, color = c.muted)
                        TextButton(onReopenContinue) { Text("Continue here") }
                    }
                }
                else -> {
                    val active = session.inUse == true
                    Banner(
                        tone = if (active) Tone.Err else Tone.Warn,
                        modifier = Modifier.testTag("loose_in_use_warning"),
                        title = if (active) "Active in another app" else null,
                        text = "This session may be open in another app. Writing here and there at once can mix the conversation.",
                        icon = if (active) PotionIcons.Bell else null,
                    )
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        PrimaryPill(
                            text = if (continuing) "Opening…" else "Continue here",
                            onClick = onContinueHere,
                            modifier = Modifier.weight(1f).testTag("loose_continue_here"),
                            enabled = !continuing,
                        )
                        SecondaryPill(
                            text = "Just read",
                            onClick = onJustRead,
                            modifier = Modifier.weight(1f).testTag("loose_just_read"),
                            enabled = !continuing,
                        )
                    }
                }
            }
        }
    }
}
