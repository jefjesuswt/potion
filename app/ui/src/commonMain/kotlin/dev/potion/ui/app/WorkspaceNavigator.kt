package dev.potion.ui.app

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import dev.potion.shared.protocol.LooseRuntime
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.sessions.HomeListActions

/** Lo que muestra el área principal: una sesión, un chat nuevo (aún sin sesión) o una sección del pie del sidebar. */
internal sealed interface Selection {
    data class Session(val id: String) : Selection
    data class Draft(val personaId: String) : Selection
    data class NewLoose(val runtime: LooseRuntime? = null) : Selection
    data class Nav(val item: NavItem) : Selection
    data class Debate(val id: String) : Selection
    /** La lista de tareas de agentes (docs/features/chats-de-agentes.md). */
    data object AgentTasks : Selection
}

/** Lo que se abre en el panel lateral derecho (escritorio) o en hoja inferior (móvil). */
internal sealed interface SideDrawer {
    data class Persona(val id: String?) : SideDrawer
    data object NewDebate : SideDrawer
}

/**
 * Dónde está el usuario en el espacio de trabajo: qué se ve en el área principal ([selection]), qué personas
 * están desplegadas en el sidebar ([expanded]), qué panel lateral está abierto ([drawer]) y la búsqueda.
 * [personaOf] dice de qué persona es una sesión, para desplegarla al abrirla.
 */
@Stable
internal class WorkspaceNavigator(private val personaOf: (String) -> String?) {
    var selection by mutableStateOf<Selection?>(null)
    var expanded by mutableStateOf(setOf<String>())
        private set
    var drawer by mutableStateOf<SideDrawer?>(null)
    var search by mutableStateOf("")

    /** Abre una sesión y despliega su persona en el sidebar, para que se vea dónde estás. */
    fun openSession(id: String, personaId: String? = null) {
        selection = Selection.Session(id)
        (personaId ?: personaOf(id))?.let { expanded = expanded + it }
    }

    fun tapPersona(p: PersonaSummary) {
        expanded = if (p.id in expanded) expanded - p.id else expanded + p.id
    }

    fun pick(item: NavItem) {
        selection = Selection.Nav(item)
    }

    fun back() {
        selection = null
    }

    fun closeDrawer() {
        drawer = null
    }

    /** "New session" desde una sesión: otra suelta con su runtime o un chat nuevo con su persona. */
    fun newSessionLike(s: SessionSummary) {
        selection = if (s.isLoose) Selection.NewLoose(LooseRuntime.fromWire(s.effectiveRuntime)) else Selection.Draft(s.personaId)
    }

    /** Lo que hacen las listas de inicio (sidebar y portada del móvil). */
    fun homeActions() = HomeListActions(
        onSelect = { openSession(it.id) },
        onOpenDebate = { selection = Selection.Debate(it.id) },
        onNewChat = { selection = Selection.Draft(it.id) },
        onEditPersona = { drawer = SideDrawer.Persona(it.id) },
        onNewPersona = { drawer = SideDrawer.Persona(null) },
        onNewDebate = { drawer = SideDrawer.NewDebate },
        onNewLooseSession = { selection = Selection.NewLoose() },
        onAgentTasks = { selection = Selection.AgentTasks },
    )
}

@Composable
internal fun rememberWorkspaceNavigator(sessions: List<SessionSummary>): WorkspaceNavigator {
    val current by rememberUpdatedState(sessions)
    return remember { WorkspaceNavigator { id -> current.firstOrNull { it.id == id }?.personaId } }
}
