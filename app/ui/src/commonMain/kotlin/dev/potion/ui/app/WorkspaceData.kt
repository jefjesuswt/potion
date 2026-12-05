package dev.potion.ui.app

import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import dev.potion.shared.PotionGraph
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.ModelOption
import dev.potion.shared.protocol.NodeSummary
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.Quota
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.debate.filterDebates
import dev.potion.ui.debate.withoutDebateSessions
import dev.potion.ui.environment.recentFolders
import dev.potion.ui.sessions.HomeListModel
import dev.potion.ui.sessions.PersonaGroup
import dev.potion.ui.sessions.filterGroups
import dev.potion.ui.sessions.filterLoosePotionSessions

/** Lo que el espacio de trabajo lee del hub, con las listas ya filtradas por la búsqueda. */
internal class WorkspaceData(
    val personas: List<PersonaSummary>,
    val sessions: List<SessionSummary>,
    val debates: List<Debate>,
    val models: List<ModelOption>,
    val quota: Quota?,
    /** Carpetas usadas hace poco, para elegir dónde empezar. */
    val recent: List<String>,
    /** Las listas de inicio (sidebar y portada del móvil). */
    val home: HomeListModel,
    /** Insignias del pie del sidebar y de la portada del móvil. */
    val badges: NavBadges,
    /** Máquinas emparejadas (nodos); vacía si el hub trabaja solo. */
    val nodes: List<NodeSummary> = emptyList(),
) {
    /** Carpetas usadas hace poco en la máquina [nodeId]. */
    fun recentOn(nodeId: String): List<String> = recentFolders(sessions.filter { it.nodeId == nodeId }.map { it.projectDir })

    fun session(id: String): SessionSummary? = sessions.firstOrNull { it.id == id }

    fun persona(id: String): PersonaSummary? = personas.firstOrNull { it.id == id }
}

@Composable
internal fun rememberWorkspaceData(graph: PotionGraph, search: String): WorkspaceData {
    val personas by graph.personas.personas.collectAsState()
    val sessions by graph.sessions.sessions.collectAsState()
    val pending by graph.permissions.pending.collectAsState()
    val models by graph.models.models.collectAsState()
    val quota by graph.quota.quota.collectAsState()
    val debates by graph.debates.debates.collectAsState()
    val cards by graph.board.cards.collectAsState()
    val nodes by graph.nodes.nodes.collectAsState()

    val visibleSessions = remember(sessions, debates) { sessions.withoutDebateSessions(debates) }
    val groups = remember(personas, visibleSessions, search) { filterGroups(PersonaGroup.build(personas, visibleSessions), search) }
    val looseSessions = remember(personas, visibleSessions, search) { filterLoosePotionSessions(visibleSessions, personas, search) }
    val visibleDebates = remember(debates, personas, search) { filterDebates(debates, personas, search) }
    val pendingBySession = rememberWaitingBySession(pending, graph.questions)
    val activities = rememberSessionActivities(sessions, graph.activities.activities, pendingBySession)
    val recent = remember(sessions) { recentFolders(sessions.filter { it.nodeId == null }.map { it.projectDir }) }
    return WorkspaceData(
        personas = personas,
        sessions = sessions,
        debates = debates,
        models = models,
        quota = quota,
        recent = recent,
        home = HomeListModel(groups, personas, visibleDebates, looseSessions, pendingBySession, activities),
        badges = NavBadges(toConfirm = cards.count { it.status == CardStatus.Verified }, permissions = pendingBySession.values.sum()),
        nodes = nodes,
    )
}
