package dev.potion.ui.sessions

import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.session.SessionActivity

/** Lo que muestran las dos listas de inicio: el sidebar de escritorio ([SessionList]) y la portada del móvil ([MobileHome]). */
data class HomeListModel(
    val groups: List<PersonaGroup>,
    val personas: List<PersonaSummary> = groups.map { it.persona },
    /** Los debates, encima de las sesiones. */
    val debates: List<Debate> = emptyList(),
    /** Sesiones de Potion sin persona en `personas.list` (`kind: "loose"`). */
    val looseSessions: List<SessionSummary> = emptyList(),
    /** Peticiones que esperan respuesta, por sesión. */
    val pendingBySession: Map<String, Int> = emptyMap(),
    /** Actividad en vivo por sesión (thinking/writing/working/done…), para las mascotas. */
    val activities: Map<String, SessionActivity> = emptyMap(),
    /** Tareas de agentes ([agentTasks]); [groups] solo lleva tus chats. Vacía = sin fila «Agent tasks». */
    val agentTasks: List<SessionSummary> = emptyList(),
)

/** Lo que se puede hacer desde las listas de inicio; cada lista usa las que muestra. */
class HomeListActions(
    val onSelect: (SessionSummary) -> Unit = {},
    val onOpenDebate: (Debate) -> Unit = {},
    /** Un chat nuevo y vacío con la persona ("New session" en el sidebar, tocar su mascota en el móvil). */
    val onNewChat: (PersonaSummary) -> Unit = {},
    val onEditPersona: (PersonaSummary) -> Unit = {},
    /** "+": crear una persona. */
    val onNewPersona: () -> Unit = {},
    /** "+": abrir un debate en grupo. */
    val onNewDebate: () -> Unit = {},
    /** "+": nueva sesión suelta sin persona. */
    val onNewLooseSession: () -> Unit = {},
    /** Fila «Agent tasks»: abrir la lista de tareas de agentes. */
    val onAgentTasks: () -> Unit = {},
)
