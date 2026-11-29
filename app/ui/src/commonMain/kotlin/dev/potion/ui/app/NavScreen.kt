package dev.potion.ui.app

import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import dev.potion.shared.PotionGraph
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.board.BoardDeps
import dev.potion.ui.board.BoardRoute
import dev.potion.ui.components.LocalActions
import dev.potion.shared.protocol.MemoryProposalDecision
import dev.potion.shared.protocol.ModelOption
import dev.potion.ui.pairing.PairDeviceDialog
import dev.potion.ui.routines.RoutinesScreen
import dev.potion.ui.settings.HubInfo
import dev.potion.ui.settings.KnowledgeAccess
import dev.potion.ui.settings.PermissionsScreen
import dev.potion.ui.settings.SettingsDialog
import dev.potion.ui.settings.SettingsPane
import dev.potion.ui.settings.SettingsSection
import dev.potion.ui.settings.SettingsSectionContent

/** La pantalla de cada sección del pie del sidebar. */
@Composable
internal fun NavScreen(
    item: NavItem,
    graph: PotionGraph,
    boardDeps: BoardDeps,
    personas: List<PersonaSummary>,
    sessions: List<SessionSummary>,
    models: List<ModelOption>,
    recentFolders: List<String>,
    connection: ConnectionState,
    wide: Boolean,
    onOpenSession: (String) -> Unit,
    onEditPersona: (PersonaSummary) -> Unit,
    onNewPersona: () -> Unit,
    onBack: (() -> Unit)?,
) {
    val actions = LocalActions.current
    when (item) {
        NavItem.Board -> BoardRoute(boardDeps, personas, recentFolders, wide, onBack, onOpenSession)
        NavItem.Permissions -> {
            val pending by graph.permissions.pending.collectAsState()
            val questionSets by graph.questions.sets.collectAsState()
            PermissionsScreen(
                pending, personas, sessions,
                onRespond = { req, decision, remember -> actions.run { graph.permissions.respond(req.requestId, decision, remember) } },
                onOpenSession = onOpenSession, onBack = onBack,
                questions = questionSets.filter { it.status == dev.potion.shared.protocol.QuestionSetStatus.Pending },
            )
        }
        NavItem.Routines -> RoutinesScreen(
            repo = graph.routines,
            personas = personas,
            recentFolders = recentFolders,
            wide = wide,
            onOpenSession = onOpenSession,
            onBack = onBack,
            sessions = sessions,
        )
        NavItem.Artifacts -> {
            var open by remember { mutableStateOf<dev.potion.shared.protocol.Artifact?>(null) }
            val dirs = remember(sessions) { sessions.map { it.projectDir }.distinct() }
            val current = open
            if (current == null) {
                dev.potion.ui.artifacts.ArtifactsScreen(graph.artifacts, dirs, onOpen = { open = it }, onBack = onBack)
            } else {
                BackHandlerCompat { open = null }
                dev.potion.ui.artifacts.ArtifactViewer(current, graph.artifacts, graph::browser, onBack = { open = null })
            }
        }
        NavItem.Evals, NavItem.Skills, NavItem.Settings -> {
            val endpoint by graph.endpoint.collectAsState()
            val theme by graph.theme.collectAsState()
            val knowledge = rememberKnowledgeAccess(graph, sessions)
            val start = item.settingsSection() ?: SettingsSection.General
            var showPair by remember { mutableStateOf(false) }
            SettingsPane(start) { section ->
                SettingsSectionContent(
                    section, personas, models,
                    HubInfo(endpoint?.url, connection, onSwitchHub = graph::unpair, onPairDevice = { showPair = true }),
                    knowledge, theme, graph::setTheme, onEditPersona, onNewPersona,
                )
            }
            if (showPair) {
                PairDeviceDialog(endpoint?.token, graph.pairing::info) { showPair = false }
            }
        }
    }
}

/** La sección del panel de ajustes que abre cada entrada del pie; null = es una pantalla propia. */
internal fun NavItem.settingsSection(): SettingsSection? = when (this) {
    NavItem.Board, NavItem.Permissions, NavItem.Routines, NavItem.Artifacts -> null
    NavItem.Evals -> SettingsSection.Evals
    NavItem.Skills -> SettingsSection.Skills
    NavItem.Settings -> SettingsSection.General
}

@Composable
internal fun SettingsRoute(
    graph: PotionGraph,
    personas: List<PersonaSummary>,
    sessions: List<SessionSummary>,
    models: List<ModelOption>,
    connection: ConnectionState,
    start: SettingsSection,
    onEditPersona: (PersonaSummary) -> Unit,
    onNewPersona: () -> Unit,
    onDismiss: () -> Unit,
) {
    val endpoint by graph.endpoint.collectAsState()
    val theme by graph.theme.collectAsState()
    val knowledge = rememberKnowledgeAccess(graph, sessions)
    var showPair by remember { mutableStateOf(false) }
    SettingsDialog(start, onDismiss) { section ->
        SettingsSectionContent(
            section, personas, models,
            HubInfo(endpoint?.url, connection, onSwitchHub = { onDismiss(); graph.unpair() }, onPairDevice = { showPair = true }),
            knowledge, theme, graph::setTheme, onEditPersona, onNewPersona,
        )
    }
    if (showPair) {
        PairDeviceDialog(endpoint?.token, graph.pairing::info) { showPair = false }
    }
}

@Composable
private fun rememberKnowledgeAccess(graph: PotionGraph, sessions: List<SessionSummary>): KnowledgeAccess {
    val reflectSessionId = sessions.maxByOrNull { it.updatedAt }?.id
    return remember(graph, reflectSessionId) {
        KnowledgeAccess(
            loadUser = graph.personas::userProfile,
            saveUser = graph.personas::saveUserProfile,
            loadPersona = graph.personas::profile,
            savePersona = { profile -> graph.personas.save(profile, create = false) },
            proposals = graph.memoryProposals.proposals,
            resolveProposal = { id, decision ->
                graph.memoryProposals.resolve(id, decision).also {
                    if (decision == MemoryProposalDecision.Approve) runCatching { graph.personas.refresh() }
                }
            },
            reflect = {
                val sid = reflectSessionId ?: error("Open a session with some activity to look for learnings.")
                graph.memoryProposals.reflect(sid)
            },
        )
    }
}
