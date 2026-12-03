package dev.potion.ui.app

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.potion.shared.PotionGraph
import dev.potion.shared.client.ConnectionState
import dev.potion.ui.components.HandleSide
import dev.potion.ui.components.ResizablePane
import dev.potion.ui.components.rememberPaneWidth
import dev.potion.ui.sessions.SessionList
import dev.potion.ui.terminal.BackgroundTasksSection
import dev.potion.ui.theme.Potion

/** Escritorio y tableta: sidebar redimensionable, área principal y, si está abierto, el panel lateral derecho. */
@Composable
internal fun WideLayout(graph: PotionGraph, data: WorkspaceData, nav: WorkspaceNavigator, connection: ConnectionState) {
    val sidebarWidth = rememberPaneWidth(300.dp)
    val drawerWidth = rememberPaneWidth(400.dp)
    Row(Modifier.fillMaxSize()) {
        ResizablePane(sidebarWidth, HandleSide.End, max = 480.dp) { Sidebar(graph, data, nav, Modifier.fillMaxSize()) }
        Box(Modifier.weight(1f)) { MainPane(nav.selection, null, graph, data, nav, connection, wide = true) }
        nav.drawer?.let { d -> ResizablePane(drawerWidth, HandleSide.Start) { SideDrawerPane(d, graph, data, nav) } }
    }
}

/** El sidebar de escritorio: cabecera con búsqueda y "+", la lista de sesiones y el pie de navegación. */
@Composable
private fun Sidebar(graph: PotionGraph, data: WorkspaceData, nav: WorkspaceNavigator, modifier: Modifier) {
    val sel = nav.selection
    val home = data.home
    Column(modifier.screenInsets(Potion.colors.bg)) {
        SidebarHeader(
            nav.search, { nav.search = it },
            canDebate = data.personas.size >= 2,
            onNewPersona = { nav.drawer = SideDrawer.Persona(null) },
            onNewDebate = { nav.drawer = SideDrawer.NewDebate },
            onNewLooseSession = { nav.selection = Selection.NewLoose() },
        )
        SessionList(
            home, nav.homeActions(),
            expanded = if (nav.search.isBlank()) nav.expanded else home.groups.map { it.persona.id }.toSet(),
            selectedSessionId = (sel as? Selection.Session)?.let { data.session(it.id) }?.id,
            draftPersonaId = (sel as? Selection.Draft)?.let { data.persona(it.personaId) }?.id,
            onPersonaTap = nav::tapPersona,
            modifier = Modifier.weight(1f),
            selectedDebateId = (sel as? Selection.Debate)?.id,
            top = { BackgroundTasksSection(graph.tasks, graph.sessions) },
        )
        SidebarNav((sel as? Selection.Nav)?.item, data.badges, nav::pick)
    }
}
