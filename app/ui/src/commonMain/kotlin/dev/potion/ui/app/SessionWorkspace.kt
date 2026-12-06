package dev.potion.ui.app

import dev.potion.ui.components.rememberPaneWidth
import dev.potion.ui.components.ResizablePane
import dev.potion.ui.components.HandleSide
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.potion.shared.PotionGraph
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.chat.ChatDeps
import dev.potion.ui.chat.ChatHeader
import dev.potion.ui.chat.ChatScreen
import dev.potion.ui.panel.GateLog
import dev.potion.ui.panel.PanelDeps
import dev.potion.ui.panel.PanelSheet
import dev.potion.ui.panel.PanelSubject
import dev.potion.ui.panel.PanelToggles
import dev.potion.ui.panel.PanelView
import dev.potion.ui.panel.RightPanel
import dev.potion.ui.panel.togglePanel
import dev.potion.ui.components.IconAction
import dev.potion.ui.components.LocalActions
import dev.potion.ui.theme.Potion
import dev.potion.ui.components.PotionIcons
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.session.SessionActivity
import dev.potion.shared.transcript.Transcript
import androidx.compose.runtime.produceState
import androidx.compose.runtime.collectAsState

/**
 * Una sesión abierta: barra superior (persona, sesión y, en escritorio, los iconos del panel) sobre
 * el chat y el panel derecho, como en Claude Code. En el móvil, el panel es una hoja inferior.
 */
@Composable
internal fun SessionWorkspace(
    session: SessionSummary,
    personas: List<PersonaSummary>,
    sessions: List<SessionSummary>,
    graph: PotionGraph,
    deps: ChatDeps,
    connected: Boolean,
    wide: Boolean,
    onSelectSession: (String) -> Unit,
    onNewSession: () -> Unit,
    onBack: (() -> Unit)?,
    activities: Map<String, SessionActivity> = emptyMap(),
    capabilities: Set<String> = emptySet(),
) {
    val actions = LocalActions.current
    var panel by remember { mutableStateOf<PanelView?>(null) }
    var sheet by remember { mutableStateOf<PanelView?>(null) }
    var gateLog by remember(session.id) { mutableStateOf<GateLog?>(null) }
    val panelDeps = remember(graph) { PanelDeps(graph.transcripts, graph.workspace, graph.environments, graph.board, graph.terminal, graph.plans, graph::browser) }
    val persona = personas.firstOrNull { it.id == session.personaId }
    val transcript by produceState(Transcript.Empty, session.id) { graph.transcripts.open(session.id).collect { value = it } }
    val plans by graph.plans.plans.collectAsState()
    val plan = plans.firstOrNull { it.sessionId == session.id }
    var planOpen by remember(session.id) { mutableStateOf(false) }
    val subject = PanelSubject(session, persona, transcript, sessions.filter { it.parentSessionId == session.id }, personas, gateLog, plan, planOpen, { planOpen = it })

    val activity = activities[session.id]
    val nodes by graph.nodes.nodes.collectAsState()

    Column(Modifier.fillMaxSize()) {
        ChatHeader(
            session, persona, sessions.filter { it.personaId == session.personaId }, onSelectSession, onNewSession, onBack,
            onStopSession = { actions.run { graph.sessions.stop(session.id) } },
            trailing = {
                if (wide) PanelToggles(panel) { panel = togglePanel(panel, it) }
                else IconAction(PotionIcons.Panel, "Open panel", { sheet = PanelView.Agent }, size = 44.dp, tint = Potion.colors.fg)
            },
            activity = activity,
            activities = activities,
            nodes = nodes,
        )
        val panelWidth = rememberPaneWidth(400.dp)
        Row(Modifier.weight(1f)) {
            ChatScreen(
                session, persona, deps, connected, Modifier.weight(1f),
                capabilities = capabilities,
                onOpenGateLog = { log ->
                    gateLog = log
                    if (wide) panel = PanelView.Terminal else sheet = PanelView.Terminal
                },
                plan = plan,
                // El plan vive en la vista Agent del panel; en el móvil, en la hoja inferior.
                onOpenPlan = { planOpen = true; if (wide) panel = PanelView.Agent else sheet = PanelView.Agent },
                wide = wide,
                activity = activity,
                nodes = nodes,
                personas = personas,
            )
            val open = panel
            if (wide && open != null) {
                ResizablePane(panelWidth, HandleSide.Start) {
                    RightPanel(open, subject, panelDeps, onClose = { panel = null; gateLog = null }, onOpenSession = onSelectSession)
                }
            }
        }
    }
    sheet?.let { v -> PanelSheet(v, subject, panelDeps, onView = { sheet = it }, onDismiss = { sheet = null }, onOpenSession = onSelectSession) }
}
