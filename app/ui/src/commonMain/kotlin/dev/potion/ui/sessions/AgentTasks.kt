package dev.potion.ui.sessions

import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionStarter
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary

// Tus chats y tareas de agentes (docs/features/chats-de-agentes.md).

/** Tus chats: lo único que va a la portada, al sidebar y a los grupos por persona. */
fun List<SessionSummary>.mine(): List<SessionSummary> = filter { it.isMine }

/**
 * Tareas de agentes (las que no abriste tú; los chats sueltos no cuentan): primero las que esperan algo de ti
 * (permiso o pregunta, [pendingBySession]), luego las que trabajan, luego el resto, las más recientes primero.
 */
fun agentTasks(sessions: List<SessionSummary>, pendingBySession: Map<String, Int> = emptyMap()): List<SessionSummary> =
    sessions.filter { !it.isMine && !it.isLoose }.sortedWith(
        compareBy<SessionSummary> {
            when {
                (pendingBySession[it.id] ?: 0) > 0 || it.state == SessionState.WaitingPermission -> 0
                it.state.isBusy -> 1
                else -> 2
            }
        }.thenByDescending { it.updatedAt },
    )

/** «{n} running» de la fila «Agent tasks»: las que trabajan ahora. */
fun runningLabel(tasks: List<SessionSummary>): String = "${tasks.count { it.state.isBusy }} running"

/** De dónde viene una tarea: «from {persona de la sesión padre}», «Review», «Arena», «Debate» o «Routine». */
fun taskOrigin(task: SessionSummary, sessions: List<SessionSummary>, personas: List<PersonaSummary>): String? = when (task.starter) {
    SessionStarter.You -> null
    SessionStarter.Agent -> parentPersonaId(task, sessions)?.let { id -> personas.firstOrNull { it.id == id } }?.let { "from ${it.name}" } ?: "Agent"
    SessionStarter.Review -> "Review"
    SessionStarter.Arena -> "Arena"
    SessionStarter.Debate -> "Debate"
    SessionStarter.Routine -> "Routine"
}

/** Las tareas de una persona: las suyas y las que lanzó ella. null = todas. */
fun tasksOfPersona(tasks: List<SessionSummary>, personaId: String?, sessions: List<SessionSummary>): List<SessionSummary> =
    if (personaId == null) tasks else tasks.filter { it.personaId == personaId || parentPersonaId(it, sessions) == personaId }

/** Las personas de los chips: las que tienen tareas o las lanzaron, en el orden de [personas]. */
fun taskPersonas(tasks: List<SessionSummary>, sessions: List<SessionSummary>, personas: List<PersonaSummary>): List<PersonaSummary> {
    val ids = tasks.flatMap { listOfNotNull(it.personaId, parentPersonaId(it, sessions)) }.toSet()
    return personas.filter { it.id in ids }
}

private fun parentPersonaId(task: SessionSummary, sessions: List<SessionSummary>): String? =
    task.parentSessionId?.let { p -> sessions.firstOrNull { it.id == p }?.personaId }
