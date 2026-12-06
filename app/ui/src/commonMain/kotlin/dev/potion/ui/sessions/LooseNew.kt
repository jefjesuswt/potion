package dev.potion.ui.sessions

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.potion.shared.data.AttachmentRepository
import dev.potion.shared.data.AttachmentTarget
import dev.potion.shared.data.EnvironmentRepository
import dev.potion.shared.data.LooseSessionRepository
import dev.potion.shared.protocol.LooseRuntime
import dev.potion.shared.protocol.LooseRuntimeInfo
import dev.potion.shared.protocol.NodeSummary
import dev.potion.ui.chat.Composer
import dev.potion.ui.chat.ComposerAttachments
import dev.potion.ui.chat.chatTriggers
import dev.potion.ui.chat.rememberAttachmentPicker
import dev.potion.ui.chat.rememberNewChatAttachments
import dev.potion.ui.components.Banner
import dev.potion.ui.components.EmptyState
import dev.potion.ui.components.LoadingBox
import dev.potion.ui.components.ScreenHeader
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.SegmentChip
import dev.potion.ui.components.Tone
import dev.potion.ui.environment.Environment
import dev.potion.ui.environment.EnvironmentPicker
import dev.potion.ui.theme.Potion

/**
 * Nueva sesión suelta (estado 6 de docs/features/sesiones.md): eliges máquina (con nodos), un runtime instalado
 * en ella y una carpeta suya (reutilizando [EnvironmentPicker]); el primer mensaje hace `session.start` con
 * `loose-<runtime>` y el `nodeId` de la máquina.
 */
@Composable
fun LooseNewScreen(
    repo: LooseSessionRepository,
    recentFolders: List<String>,
    environments: EnvironmentRepository,
    connected: Boolean,
    onStart: (runtime: LooseRuntime, environment: Environment, text: String, nodeId: String?, draftId: String?, attachments: List<String>) -> Unit,
    onBack: (() -> Unit)?,
    initialRuntime: LooseRuntime? = null,
    modifier: Modifier = Modifier,
    nodes: List<NodeSummary> = emptyList(),
    capabilities: Set<String> = emptySet(),
    attachments: AttachmentRepository? = null,
    /** Carpetas recientes de cada máquina (null = la del hub). */
    recentFoldersOn: (String?) -> List<String> = { recentFolders },
) {
    var machine by remember { mutableStateOf<String?>(null) }
    val machineEnv = remember(environments, machine) { environments.forMachine(machine) }
    val machineRecent = remember(machine, recentFolders) { recentFoldersOn(machine) }
    var runtimes by remember { mutableStateOf<List<LooseRuntimeInfo>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var reloadKey by remember { mutableStateOf(0) }

    LaunchedEffect(repo, reloadKey) {
        error = null
        try {
            runtimes = repo.runtimes()
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Throwable) {
            error = e.message ?: "Failed to load installed runtimes."
        }
    }

    val available = runtimes?.filter { it.nodeId == machine }
    var picked by remember(initialRuntime, available) {
        mutableStateOf(
            available?.firstOrNull { it.runtime == initialRuntime }?.runtime
                ?: available?.firstOrNull()?.runtime
                ?: initialRuntime,
        )
    }
    var env by rememberSaveable(machine, stateSaver = LooseEnvSaver) {
        mutableStateOf(machineRecent.firstOrNull()?.let { Environment.Folder(it) } ?: Environment.None)
    }

    Column(modifier.fillMaxSize()) {
        ScreenHeader(
            title = "New session",
            onBack = onBack,
            compact = true,
            leading = picked?.let { rt -> { LooseRuntimeBadge(rt.wire) } },
        )
        when {
            error != null -> Box(Modifier.weight(1f).fillMaxWidth().padding(20.dp), contentAlignment = Alignment.TopCenter) {
                Banner(Tone.Err, text = error, action = { SecondaryPill("Retry", { reloadKey++ }) })
            }
            available == null -> LoadingBox(Modifier.weight(1f).fillMaxWidth(), text = "Checking installed runtimes…")
            available.isEmpty() -> Column(Modifier.weight(1f).fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                MachinePicker(nodes, machine) { machine = it }
                EmptyState(
                    title = "No runtimes installed",
                    text = "Install Claude Code, opencode, or Antigravity on ${machineOf(machine, nodes).name.lowercase()} to start a session.",
                )
            }
            else -> {
                val activeRuntime = picked ?: available.first().runtime
                val runtimeName = available.firstOrNull { it.runtime == activeRuntime }?.name ?: runtimeDisplayName(activeRuntime.wire)
                Box(Modifier.weight(1f).fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                    Column(
                        Modifier.verticalScroll(rememberScrollState()),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        Text("Start a session without a persona", style = MaterialTheme.typography.headlineSmall)
                        Text("Pick a runtime and where to work.", style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted)
                        MachinePicker(nodes, machine) { machine = it }
                        Row(
                            Modifier.horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            available.forEach { info ->
                                SegmentChip(
                                    text = info.name,
                                    selected = info.runtime == activeRuntime,
                                    modifier = Modifier.testTag("loose_pick_runtime_${info.runtime.wire}"),
                                ) { picked = info.runtime }
                            }
                        }
                        EnvironmentPicker(env, machineRecent, machineEnv, onChange = { env = it })
                    }
                }
                Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    val draft = attachments?.let { rememberNewChatAttachments((env as? Environment.Folder)?.path, it) }
                    val pick = rememberAttachmentPicker { draft?.add(it) }
                    val nodeSession = machine != null
                    val composerAttachments = if (draft != null && "attachments" in capabilities) {
                        ComposerAttachments(draft, nodeSession = nodeSession, onPick = { pick?.invoke() })
                    } else null
                    Composer(
                        agentName = runtimeName,
                        busy = false,
                        enabled = connected && machineOf(machine, nodes).online,
                        placeholder = when {
                            !connected -> "Can't reach the hub"
                            !machineOf(machine, nodes).online -> offlineComposerText(machineOf(machine, nodes).name)
                            else -> "Message $runtimeName…"
                        },
                        onSend = { text, _ -> onStart(activeRuntime, env, text, machine, (draft?.target as? AttachmentTarget.Draft)?.draftId, draft?.uploadedIds ?: emptyList()); draft?.markSent() },
                        onInterrupt = {},
                        modifier = Modifier.widthIn(max = 720.dp),
                        triggers = remember(env, activeRuntime) {
                            chatTriggers(machineEnv, activeRuntime.wire, (env as? Environment.Folder)?.path)
                        },
                        attachments = composerAttachments,
                    )
                }
            }
        }
    }
}

/** Elegir máquina (`loose_pick_machine`), solo con más de una. */
@Composable
private fun MachinePicker(nodes: List<NodeSummary>, selected: String?, onPick: (String?) -> Unit) {
    if (nodes.isEmpty()) return
    Row(
        Modifier.horizontalScroll(rememberScrollState()).testTag("loose_pick_machine"),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        machines(nodes).forEach { m ->
            SegmentChip(
                text = if (m.online) m.name else "${m.name} · offline",
                selected = m.nodeId == selected,
                modifier = Modifier.testTag("loose_pick_machine_${m.nodeId ?: "main"}"),
            ) { onPick(m.nodeId) }
        }
    }
}

private val LooseEnvSaver = Saver<Environment, String>(
    save = { (it as? Environment.Folder)?.path ?: "" },
    restore = { if (it.isEmpty()) Environment.None else Environment.Folder(it) },
)
