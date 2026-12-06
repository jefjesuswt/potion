package dev.potion.ui.app

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.potion.shared.PotionGraph
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.protocol.Debate
import dev.potion.ui.board.BoardDeps
import dev.potion.ui.chat.ChatDeps
import dev.potion.ui.chat.NewChatScreen
import dev.potion.ui.components.EmptyState
import dev.potion.ui.components.LocalActions
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.debate.DebateOutcomeActions
import dev.potion.ui.debate.DebateScreen
import dev.potion.ui.debate.debateDraft
import dev.potion.ui.environment.Environment
import dev.potion.ui.sessions.AgentTasksModel
import dev.potion.ui.sessions.AgentTasksScreen
import dev.potion.ui.sessions.LooseNewScreen
import dev.potion.ui.theme.Potion

/**
 * El área principal: elige la pantalla de [sel] (debate, sección del pie, sesión suelta nueva, chat nuevo o
 * sesión) o, sin nada elegido, el estado vacío. [sel] llega aparte para que la pantalla que sale en la
 * transición del móvil siga mostrando lo suyo.
 */
@Composable
internal fun MainPane(
    sel: Selection?,
    onBack: (() -> Unit)?,
    graph: PotionGraph,
    data: WorkspaceData,
    nav: WorkspaceNavigator,
    connection: ConnectionState,
    wide: Boolean,
) {
    val actions = LocalActions.current
    val connected = connection is ConnectionState.Connected
    val capabilities = (connection as? ConnectionState.Connected)?.capabilities ?: emptySet()
    val chatDeps = remember(graph) { ChatDeps(graph.sessions, graph.transcripts, graph.permissions, graph.models, graph.quota, graph.board, graph.environments, graph.questions, graph.workspace, graph.crew, graph.attachments) }
    val boardDeps = remember(graph) { BoardDeps(graph.board, graph.evidence, graph.sessions, graph.environments, graph.permissions, graph.questions) }
    val selectedSession = (sel as? Selection.Session)?.let { data.session(it.id) }
    val draftPersona = (sel as? Selection.Draft)?.let { data.persona(it.personaId) }
    val personas = data.personas
    Column(Modifier.screenInsets(Potion.colors.bg)) {
        OfflineBanner(connection, graph.hub::retryNow, Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp).align(Alignment.CenterHorizontally))
        Box(Modifier.weight(1f)) {
            when {
                sel is Selection.Debate -> data.debates.firstOrNull { it.id == sel.id }?.let { d ->
                    DebateRoom(d, graph, data, onBack, connected, onOpenBoard = { nav.pick(NavItem.Board) })
                }
                sel is Selection.AgentTasks -> AgentTasksScreen(
                    AgentTasksModel(data.home.agentTasks, data.sessions, personas, data.home.pendingBySession, data.home.activities),
                    onOpen = { nav.openSession(it.id) }, onBack = onBack,
                )
                sel is Selection.Nav -> NavScreen(
                    sel.item, graph, boardDeps, personas, data.sessions, data.models, data.recent, connection, wide,
                    onOpenSession = { nav.openSession(it) },
                    onEditPersona = { nav.drawer = SideDrawer.Persona(it.id) },
                    onNewPersona = { nav.drawer = SideDrawer.Persona(null) },
                    onBack = onBack,
                    onNewLooseSession = { nav.selection = Selection.NewLoose() },
                    environments = data.environments,
                )
                sel is Selection.NewLoose -> LooseNewScreen(
                    graph.loose, data.recent, graph.environments, connected,
                    onStart = { rt, env, text, nodeId, draftId, attachments ->
                        actions.run {
                            val s = graph.sessions.start(rt.personaId, (env as? Environment.Folder)?.path, text, nodeId = nodeId, attachments = attachments, draftId = draftId)
                            nav.openSession(s.id, s.personaId)
                        }
                    },
                    onBack = onBack, initialRuntime = sel.runtime,
                    nodes = data.nodes,
                    capabilities = capabilities,
                    attachments = graph.attachments,
                    recentFoldersOn = { nodeId -> if (nodeId == null) data.recent else data.recentOn(nodeId) },
                )
                draftPersona != null -> NewChatScreen(
                    persona = draftPersona,
                    recentFolders = data.recent,
                    environments = graph.environments,
                    models = data.models,
                    quota = data.quota,
                    runtimeUsage = graph.quota::runtimeUsage,
                    connected = connected,
                    onStart = { env, text, settings, draftId, attachments ->
                        actions.run {
                            val s = graph.sessions.start(draftPersona.id, (env as? Environment.Folder)?.path, text, settings = settings, attachments = attachments, draftId = draftId)
                            nav.openSession(s.id, s.personaId)
                        }
                    },
                    onBack = onBack,
                    capabilities = capabilities,
                    attachments = graph.attachments,
                )
                selectedSession != null -> SessionWorkspace(
                    session = selectedSession,
                    personas = personas,
                    sessions = data.sessions,
                    graph = graph,
                    deps = chatDeps,
                    connected = connected,
                    capabilities = capabilities,
                    wide = wide,
                    onSelectSession = nav::openSession,
                    onNewSession = { nav.newSessionLike(selectedSession) },
                    onBack = onBack, activities = data.home.activities,
                )
                else -> EmptyState(
                    text = if (personas.isEmpty()) "No personas in this hub yet." else "Pick a persona to start a chat or open a debate.",
                    actions = {
                        if (personas.isEmpty()) PrimaryPill("New persona", { nav.drawer = SideDrawer.Persona(null) })
                        else if (personas.size >= 2) SecondaryPill("New debate", { nav.drawer = SideDrawer.NewDebate })
                    },
                )
            }
        }
    }
}

/** Un debate: la sesión de quien habla ya manda su texto a trozos, y el debate lo enseña en directo. */
@Composable
private fun DebateRoom(d: Debate, graph: PotionGraph, data: WorkspaceData, onBack: (() -> Unit)?, connected: Boolean, onOpenBoard: () -> Unit) {
    val actions = LocalActions.current
    val outcome = remember(d.id, graph) { DebateOutcomeActions(d.id, graph.debates, actions, onOpenBoard) }
    val speakingSession = d.speaking?.let { d.sessionIds[it] }
    val draft by produceState<String?>(null, speakingSession) {
        value = null
        speakingSession?.let { id -> graph.transcripts.open(id).collect { value = debateDraft(it) } }
    }
    DebateScreen(
        d,
        data.personas,
        onSteer = { text -> actions.run { graph.debates.steer(d.id, text) } },
        onClose = { withOutcome -> actions.run { graph.debates.close(d.id, withOutcome) } },
        onBack = onBack,
        connected = connected,
        draft = draft,
        outcomeActions = outcome,
    )
}
