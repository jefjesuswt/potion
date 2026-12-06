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
import dev.potion.ui.environment.EnvironmentSelection
import dev.potion.shared.protocol.MemoryProposalDecision
import dev.potion.shared.protocol.ModelOption
import dev.potion.ui.pairing.PairDeviceDialog
import dev.potion.ui.playful.LocalReactions
import dev.potion.ui.playful.withReactions
import dev.potion.ui.routines.RoutinesScreen
import dev.potion.ui.sessions.LooseReadScreen
import dev.potion.ui.sessions.LooseSessionsScreen
import dev.potion.ui.settings.AllSettings
import dev.potion.ui.settings.HubInfo
import dev.potion.ui.settings.KnowledgeAccess
import dev.potion.ui.settings.PermissionsScreen
import dev.potion.ui.settings.SettingsPane
import dev.potion.ui.settings.SettingsSection
import dev.potion.ui.settings.SettingsSectionContent
import dev.potion.ui.settings.NodesAccess
import dev.potion.ui.settings.LocalNotificationsAccess
import dev.potion.ui.settings.mobileSettingsItems
import dev.potion.ui.settings.SearchServiceAccess
import dev.potion.ui.settings.UpdateAccess
import dev.potion.ui.settings.mobileSettingsItems
import dev.potion.ui.settings.rememberKnowledgeSectionState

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
    onNewLooseSession: () -> Unit = {},
    environments: EnvironmentSelection? = null,
) {
    val actions = LocalActions.current
    when (item) {
        NavItem.Board -> BoardRoute(boardDeps, personas, recentFolders, wide, onBack, onOpenSession, environments)
        NavItem.Sessions -> {
            var open by remember { mutableStateOf<dev.potion.shared.protocol.LooseSession?>(null) }
            val current = open
            val nodes by graph.nodes.nodes.collectAsState()
            if (current == null) {
                LooseSessionsScreen(graph.loose, nodes, onOpen = { open = it }, onBack = onBack, onNewSession = onNewLooseSession)
            } else {
                BackHandlerCompat { open = null }
                LooseReadScreen(
                    session = current,
                    repo = graph.loose,
                    onContinued = { summary ->
                        graph.sessions.upsert(summary)
                        onOpenSession(summary.id)
                    },
                    onBack = { open = null },
                    nodes = nodes,
                )
            }
        }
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
            val reduceMotion by graph.reduceMotion.collectAsState()
            val playful by graph.playfulMode.collectAsState()
            val knowledge = rememberKnowledgeAccess(graph, sessions)
            val start = item.settingsSection() ?: SettingsSection.General
            var showPair by remember { mutableStateOf(false) }
            val nodes by graph.nodes.nodes.collectAsState()
            val hub = HubInfo(
                endpoint?.url, connection,
                onSwitchHub = { onBack?.invoke(); graph.unpair() },
                onPairDevice = { showPair = true },
                search = SearchServiceAccess(graph.search::status, graph.search::control),
                update = UpdateAccess(graph.deploy::status, graph.deploy::check, { graph.deploy.start() }),
                nodes = NodesAccess(nodes, graph.nodes::createPairing, graph.nodes::remove),
            )
            val notifications = LocalNotificationsAccess.current
            if (wide) {
                SettingsPane(start) { section ->
                    SettingsSectionContent(
                        section, personas, models, hub, knowledge, theme, graph::setTheme, onEditPersona, onNewPersona,
                        reduceMotion = reduceMotion, onSetReduceMotion = graph::setReduceMotion,
                        playful = playful, onSetPlayful = graph::setPlayfulMode,
                        notifications = notifications, onPairNotifications = { showPair = true },
                    )
                }
            } else {
                val knowledgeState = rememberKnowledgeSectionState(knowledge)
                AllSettings(onBack = onBack) {
                    mobileSettingsItems(
                        personas, models, hub, knowledge, knowledgeState, theme, graph::setTheme,
                        reduceMotion = reduceMotion, onSetReduceMotion = graph::setReduceMotion,
                        playful = playful, onSetPlayful = graph::setPlayfulMode,
                        notifications = notifications, onPairNotifications = { showPair = true },
                    )
                }
            }
            if (showPair) {
                PairDeviceDialog(endpoint?.token, graph.pairing::info) { showPair = false }
            }
        }
    }
}

/** La sección del panel de ajustes que abre cada entrada del pie; null = es una pantalla propia. */
internal fun NavItem.settingsSection(): SettingsSection? = when (this) {
    NavItem.Board, NavItem.Sessions, NavItem.Permissions, NavItem.Routines, NavItem.Artifacts -> null
    NavItem.Evals -> SettingsSection.Evals
    NavItem.Skills -> SettingsSection.Skills
    NavItem.Settings -> SettingsSection.General
}

@Composable
private fun rememberKnowledgeAccess(graph: PotionGraph, sessions: List<SessionSummary>): KnowledgeAccess {
    val reflectSessionId = sessions.maxByOrNull { it.updatedAt }?.id
    val reactions = LocalReactions.current
    return remember(graph, reflectSessionId, reactions) {
        val access = KnowledgeAccess(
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
        reactions?.let(access::withReactions) ?: access
    }
}
