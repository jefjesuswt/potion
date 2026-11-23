package dev.potion.ui.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.potion.shared.PotionGraph
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.chat.ChatDeps
import dev.potion.ui.chat.ChatHeader
import dev.potion.ui.chat.ChatScreen
import dev.potion.ui.panel.PanelDeps
import dev.potion.ui.panel.PanelSheet
import dev.potion.ui.panel.PanelSubject
import dev.potion.ui.panel.PanelToggles
import dev.potion.ui.panel.PanelView
import dev.potion.ui.panel.RightPanel
import dev.potion.ui.panel.togglePanel
import dev.potion.ui.components.PotionIcons
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.transcript.Transcript
import androidx.compose.runtime.produceState
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.foundation.layout.size
import dev.potion.ui.components.LocalActions
import dev.potion.ui.settings.SettingsSection
import dev.potion.ui.components.rememberActionRunner
import dev.potion.ui.pairing.PairingScreen
import dev.potion.ui.sessions.PersonaTap
import dev.potion.ui.sessions.personaTap
import dev.potion.ui.chat.NewChatScreen
import dev.potion.ui.environment.Environment
import dev.potion.ui.environment.recentFolders
import androidx.compose.foundation.layout.padding
import dev.potion.ui.sessions.PersonaGroup
import dev.potion.ui.sessions.SessionList
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionTheme
import dev.potion.shared.protocol.CardStatus
import dev.potion.ui.board.BoardDeps
import dev.potion.ui.sessions.filterGroups

/** Raíz de la UI, común a Android y escritorio. [defaultHubUrl] sugiere la URL al emparejar. */
@Composable
fun PotionApp(graph: PotionGraph, defaultHubUrl: String = "ws://127.0.0.1:7317/ws") {
    PotionTheme {
        val snackbar = remember { SnackbarHostState() }
        val actions = rememberActionRunner(snackbar)
        val connection by graph.hub.connection.collectAsState()
        CompositionLocalProvider(LocalActions provides actions) {
            Scaffold(
                snackbarHost = { SnackbarHost(snackbar) },
                containerColor = Potion.colors.bg,
                // Cada pantalla pinta su fondo detrás de las barras del sistema y se aparta de ellas
                // ella misma (screenInsets): si lo hiciera el Scaffold, asomaría el fondo de la ventana.
                contentWindowInsets = WindowInsets(0),
            ) { _ ->
                when (connection) {
                    ConnectionState.NotPaired, ConnectionState.Unauthorized -> Box(Modifier.screenInsets(Potion.colors.bg)) {
                        PairingScreen(graph.endpoint.value?.url ?: defaultHubUrl, rejected = connection == ConnectionState.Unauthorized, onPair = graph::pair)
                    }
                    else -> Workspace(graph, connection)
                }
            }
        }
    }
}

/** Lo que muestra el área principal: una sesión, un chat nuevo (aún sin sesión) o una sección del pie del sidebar. */
private sealed interface Selection {
    data class Session(val id: String) : Selection
    data class Draft(val personaId: String) : Selection
    data class Nav(val item: NavItem) : Selection
}

@Composable
private fun Workspace(graph: PotionGraph, connection: ConnectionState) {
    val actions = LocalActions.current
    val personas by graph.personas.personas.collectAsState()
    val sessions by graph.sessions.sessions.collectAsState()
    val pending by graph.permissions.pending.collectAsState()
    val models by graph.models.models.collectAsState()
    val quota by graph.quota.quota.collectAsState()
    var selection by remember { mutableStateOf<Selection?>(null) }
    var expanded by remember { mutableStateOf(setOf<String>()) }
    var search by remember { mutableStateOf("") }
    // Evals, Skills & MCP y Settings se abren en el panel de ajustes, sin cambiar lo que tienes abierto.
    var settingsAt by remember { mutableStateOf<SettingsSection?>(null) }
    val deps = remember(graph) { ChatDeps(graph.sessions, graph.transcripts, graph.permissions, graph.models, graph.quota) }
    val boardDeps = remember(graph) { BoardDeps(graph.board, graph.evidence, graph.sessions) }
    val cards by graph.board.cards.collectAsState()

    val groups = filterGroups(PersonaGroup.build(personas, sessions), search)
    val pendingBySession = pending.groupingBy { it.sessionId }.eachCount()
    val connected = connection is ConnectionState.Connected
    val selectedSession = (selection as? Selection.Session)?.let { sel -> sessions.firstOrNull { it.id == sel.id } }
    val draftPersona = (selection as? Selection.Draft)?.let { sel -> personas.firstOrNull { it.id == sel.personaId } }
    val recent = recentFolders(sessions.map { it.projectDir })

    /** Abre una sesión y despliega su persona en el sidebar, para que se vea dónde estás. */
    fun openSession(id: String, personaId: String? = null) {
        selection = Selection.Session(id)
        (personaId ?: sessions.firstOrNull { it.id == id }?.personaId)?.let { expanded = expanded + it }
    }
    fun tapPersona(p: PersonaSummary) {
        val open = p.id in expanded || sessions.none { it.personaId == p.id }
        when (personaTap(open)) {
            PersonaTap.Expand -> expanded = expanded + p.id
            PersonaTap.NewChat -> selection = Selection.Draft(p.id)
        }
    }

    BoxWithConstraints(Modifier.fillMaxSize()) {
        val wide = maxWidth >= 840.dp
        val badges = NavBadges(toConfirm = cards.count { it.status == CardStatus.Verified }, permissions = pending.size)
        fun pick(item: NavItem) { item.settingsSection()?.let { settingsAt = it } ?: run { selection = Selection.Nav(item) } }
        // En el móvil el pie del sidebar es la barra inferior ([BottomNav]); en escritorio va bajo la lista.
        val list = @Composable { mod: Modifier, footer: Boolean ->
            Column(mod.screenInsets(Potion.colors.bg)) {
                SidebarHeader(search, { search = it }, onNewPersona = { actions.notify("Creating personas from the app is coming soon.") })
                SessionList(
                    groups, if (search.isBlank()) expanded else groups.map { it.persona.id }.toSet(),
                    selectedSessionId = selectedSession?.id,
                    draftPersonaId = draftPersona?.id,
                    pendingBySession = pendingBySession,
                    onPersonaTap = ::tapPersona,
                    onSelect = { openSession(it.id) },
                    modifier = Modifier.weight(1f),
                )
                if (footer) SidebarNav((selection as? Selection.Nav)?.item, badges, ::pick)
            }
        }
        val main = @Composable { onBack: (() -> Unit)? ->
            Column(Modifier.screenInsets(Potion.colors.surface)) {
                OfflineBanner(connection, graph.hub::retryNow, Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp).align(Alignment.CenterHorizontally))
                Box(Modifier.weight(1f)) {
                    when {
                        selection is Selection.Nav -> NavScreen(
                            (selection as Selection.Nav).item, graph, boardDeps, personas, sessions, recent, connection, wide,
                            onOpenSession = { openSession(it) }, onBack = onBack,
                        )
                        draftPersona != null -> NewChatScreen(
                            persona = draftPersona,
                            recentFolders = recent,
                            environments = graph.environments,
                            models = models,
                            quota = quota,
                            runtimeUsage = graph.quota::runtimeUsage,
                            connected = connected,
                            onStart = { env, text, settings ->
                                actions.run {
                                    val s = graph.sessions.start(draftPersona.id, (env as? Environment.Folder)?.path, text, settings = settings)
                                    openSession(s.id, s.personaId)
                                }
                            },
                            onBack = onBack,
                        )
                        selectedSession != null -> SessionWorkspace(
                            session = selectedSession,
                            personas = personas,
                            sessions = sessions,
                            graph = graph,
                            deps = deps,
                            connected = connected,
                            wide = wide,
                            onSelectSession = ::openSession,
                            onNewSession = { selection = Selection.Draft(selectedSession.personaId) },
                            onBack = onBack,
                        )
                        else -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                            Text("Tap a persona to see their sessions or start a chat.", style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted)
                        }
                    }
                }
            }
        }
        settingsAt?.let { SettingsRoute(graph, personas, models, connection, it) { settingsAt = null } }
        if (wide) {
            Row(Modifier.fillMaxSize()) {
                list(Modifier.width(300.dp).fillMaxHeight(), true)
                VerticalDivider(color = Potion.colors.border)
                Box(Modifier.weight(1f)) { main(null) }
            }
        } else if (selectedSession != null || draftPersona != null) {
            BackHandlerCompat { selection = null }
            main { selection = null }
        } else {
            // Pantallas de primer nivel del móvil: Chats (la lista), Board o Permissions, con la barra abajo.
            val nav = (selection as? Selection.Nav)?.item
            Column(Modifier.fillMaxSize().background(Potion.colors.bg)) {
                Box(Modifier.weight(1f).consumeWindowInsets(WindowInsets.navigationBars)) {
                    if (nav != null) {
                        BackHandlerCompat { selection = null }
                        main(null)
                    } else {
                        list(Modifier.fillMaxSize(), false)
                    }
                }
                BottomNav(nav, badges, onChats = { selection = null }, onSelect = ::pick)
            }
        }
    }
}

/** Fondo de pantalla completa (también detrás de las barras del sistema) y contenido apartado de ellas y del teclado. */
@Composable
private fun Modifier.screenInsets(color: androidx.compose.ui.graphics.Color): Modifier =
    fillMaxSize().background(color).windowInsetsPadding(WindowInsets.safeDrawing)

/**
 * Una sesión abierta: barra superior (persona, sesión y, en escritorio, los iconos del panel) sobre
 * el chat y el panel derecho, como en Claude Code. En el móvil, el panel es una hoja inferior.
 */
@Composable
private fun SessionWorkspace(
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
) {
    var panel by remember { mutableStateOf<PanelView?>(null) }
    var sheet by remember { mutableStateOf<PanelView?>(null) }
    val panelDeps = remember(graph) { PanelDeps(graph.transcripts, graph.workspace) }
    val persona = personas.firstOrNull { it.id == session.personaId }
    val transcript by produceState(Transcript.Empty, session.id) { graph.transcripts.open(session.id).collect { value = it } }
    val subject = PanelSubject(session, persona, transcript, sessions.filter { it.parentSessionId == session.id }, personas)

    Column(Modifier.fillMaxSize()) {
        ChatHeader(
            session, persona, sessions.filter { it.personaId == session.personaId }, onSelectSession, onNewSession, onBack,
            trailing = {
                if (wide) PanelToggles(panel) { panel = togglePanel(panel, it) }
                else IconButton({ sheet = PanelView.Agent }) { Icon(PotionIcons.Panel, "Open panel", Modifier.size(20.dp)) }
            },
        )
        Row(Modifier.weight(1f)) {
            ChatScreen(session, persona, deps, connected, Modifier.weight(1f))
            val open = panel
            if (wide && open != null) {
                VerticalDivider(color = Potion.colors.border)
                RightPanel(open, subject, panelDeps, onClose = { panel = null }, onOpenSession = onSelectSession)
            }
        }
    }
    sheet?.let { v -> PanelSheet(v, subject, panelDeps, onView = { sheet = it }, onDismiss = { sheet = null }, onOpenSession = onSelectSession) }
}
