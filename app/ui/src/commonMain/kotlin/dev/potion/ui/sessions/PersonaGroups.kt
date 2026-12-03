package dev.potion.ui.sessions

import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.chat.sessionLabel
import dev.potion.ui.persona.roleLabel

/** Una persona con sus sesiones (las más recientes primero). */
data class PersonaGroup(val persona: PersonaSummary, val sessions: List<SessionSummary>) {
    /** La mascota de la persona muestra su sesión más urgente: esperar permiso es la señal más visible. */
    val headline: SessionState? get() = sessions.map { it.state }.minByOrNull { urgency.indexOf(it) }

    companion object {
        private val urgency = listOf(
            SessionState.WaitingPermission, SessionState.Error, SessionState.Running, SessionState.Starting,
            SessionState.Queued, SessionState.Idle, SessionState.Stopped,
        )

        /** Coordinador primero; luego el resto por actividad reciente. */
        fun build(personas: List<PersonaSummary>, sessions: List<SessionSummary>): List<PersonaGroup> =
            personas.map { p -> PersonaGroup(p, sessions.filter { it.personaId == p.id }) }
                .sortedWith(compareBy<PersonaGroup> { it.persona.role != "coordinador" }.thenByDescending { g -> g.sessions.maxOfOrNull { it.updatedAt } ?: 0L })
    }
}

/**
 * Búsqueda del sidebar: una persona que coincide (nombre, rol o modelo) sale con todas sus sesiones;
 * si solo coinciden algunas sesiones (título o proyecto), sale con esas.
 */
fun filterGroups(groups: List<PersonaGroup>, query: String): List<PersonaGroup> {
    val q = query.trim()
    if (q.isEmpty()) return groups
    fun String.hit() = contains(q, ignoreCase = true)
    return groups.mapNotNull { g ->
        val p = g.persona
        if (p.name.hit() || p.role.hit() || roleLabel(p.role).hit() || p.model.hit()) g
        else g.sessions.filter {
            sessionLabel(it).hit() || it.title.hit() || it.projectDir.hit() || plainPreview(it.preview.orEmpty()).hit()
        }.takeIf { it.isNotEmpty() }?.let { g.copy(sessions = it) }
    }
}
