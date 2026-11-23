package dev.potion.ui.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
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
import dev.potion.ui.chat.ChatScreen
import dev.potion.ui.components.LocalActions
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

/** Lo que muestra el área principal: una sesión existente o un chat nuevo (aún sin sesión) con una persona. */
private sealed interface Selection {
    data class Session(val id: String) : Selection
    data class Draft(val personaId: String) : Selection
}

@Composable
private fun Workspace(graph: PotionGraph, connection: ConnectionState) {
    val actions = LocalActions.current
    val personas by graph.personas.personas.collectAsState()
    val sessions by graph.sessions.sessions.collectAsState()
    val pending by graph.permissions.pending.collectAsState()
    val models by graph.models.models.collectAsState()
    var selection by remember { mutableStateOf<Selection?>(null) }
    var expanded by remember { mutableStateOf(setOf<String>()) }
    val deps = remember(graph) { ChatDeps(graph.sessions, graph.transcripts, graph.permissions, graph.models) }

    val groups = PersonaGroup.build(personas, sessions)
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
        val list = @Composable { mod: Modifier ->
            Column(mod.screenInsets(Potion.colors.bg)) {
                SidebarHeader(connection, pending.size)
                SessionList(
                    groups, expanded,
                    selectedSessionId = selectedSession?.id,
                    draftPersonaId = draftPersona?.id,
                    pendingBySession = pendingBySession,
                    onPersonaTap = ::tapPersona,
                    onSelect = { openSession(it.id) },
                    modifier = Modifier.weight(1f),
                )
            }
        }
        val main = @Composable { onBack: (() -> Unit)? ->
            Column(Modifier.screenInsets(Potion.colors.surface)) {
                OfflineBanner(connection, graph.hub::retryNow, Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp).align(Alignment.CenterHorizontally))
                Box(Modifier.weight(1f)) {
                    when {
                        draftPersona != null -> NewChatScreen(
                            persona = draftPersona,
                            recentFolders = recent,
                            environments = graph.environments,
                            models = models,
                            connected = connected,
                            onStart = { env, text, settings ->
                                actions.run {
                                    val s = graph.sessions.start(draftPersona.id, (env as? Environment.Folder)?.path, text, settings = settings)
                                    openSession(s.id, s.personaId)
                                }
                            },
                            onBack = onBack,
                        )
                        selectedSession != null -> ChatScreen(
                            session = selectedSession,
                            persona = personas.firstOrNull { it.id == selectedSession.personaId },
                            siblings = sessions.filter { it.personaId == selectedSession.personaId },
                            deps = deps,
                            connected = connected,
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
        if (wide) {
            Row(Modifier.fillMaxSize()) {
                list(Modifier.width(300.dp).fillMaxHeight())
                VerticalDivider(color = Potion.colors.border)
                Box(Modifier.weight(1f)) { main(null) }
            }
        } else if (selection != null && (selectedSession != null || draftPersona != null)) {
            BackHandlerCompat { selection = null }
            main { selection = null }
        } else {
            list(Modifier.fillMaxSize())
        }
    }
}

/** Fondo de pantalla completa (también detrás de las barras del sistema) y contenido apartado de ellas y del teclado. */
@Composable
private fun Modifier.screenInsets(color: androidx.compose.ui.graphics.Color): Modifier =
    fillMaxSize().background(color).windowInsetsPadding(WindowInsets.safeDrawing)
