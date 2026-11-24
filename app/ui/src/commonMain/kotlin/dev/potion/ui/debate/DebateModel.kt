package dev.potion.ui.debate

import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.DebateEnd
import dev.potion.shared.protocol.DebateStatus
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.transcript.Transcript
import dev.potion.ui.chat.sessionLabel
import dev.potion.shared.transcript.TranscriptItem

/** Por qué se cerró, en una línea. */
fun DebateEnd.label(): String = when (this) {
    DebateEnd.OthersPassed -> "Everyone else passed"
    DebateEnd.AllPassed -> "Everyone passed"
    DebateEnd.Coordinator -> "The coordinator closed it"
    DebateEnd.MaxTurns -> "Out of turns"
    DebateEnd.User -> "You closed it"
    DebateEnd.Error -> "A session couldn't go on"
    DebateEnd.Interrupted -> "Hub restarted · write to continue"
}

/** Turnos de las personas del debate (las intervenciones humanas no consumen maxTurns). */
fun Debate.personaTurnCount(): Int = turns.count { !it.isHuman }

/** El estado del debate para la lista: a quién le toca, o por qué se cerró. */
fun debateLine(d: Debate, personas: List<PersonaSummary>): String {
    val name = { id: String -> personas.firstOrNull { it.id == id }?.name ?: id }
    return if (d.status == DebateStatus.Running) "Round ${d.round + 1} · ${d.speaking?.let(name) ?: "…"} is speaking"
    else "Closed · ${d.endedBy?.label() ?: "done"}"
}

/** Elegir personas para el grupo: el orden en que las tocas es el orden en que hablan. */
fun toggleMember(picked: List<String>, id: String): List<String> = if (id in picked) picked - id else picked + id

/** Filtra debates por tema o por el nombre de cualquiera de sus participantes. */
fun filterDebates(debates: List<Debate>, personas: List<PersonaSummary>, query: String): List<Debate> {
    val q = query.trim()
    if (q.isEmpty()) return debates
    val names = personas.associate { it.id to it.name }
    return debates.filter { d ->
        d.topic.contains(q, ignoreCase = true) ||
            d.personaIds.any { id -> (names[id] ?: id).contains(q, ignoreCase = true) }
    }
}

/**
 * Lo que va diciendo quien tiene el turno, en directo: el texto de su sesión desde el último mensaje que le
 * pasó el hub. null si ese turno ya terminó (entonces el texto llega como turno del debate) o aún no hay nada.
 */
fun debateDraft(t: Transcript): String? {
    val start = t.items.indexOfLast { it is TranscriptItem.User }
    if (start < 0) return null
    val turn = t.items.subList(start + 1, t.items.size)
    if (turn.any { it is TranscriptItem.TurnEnded || it is TranscriptItem.Failure }) return null
    return turn.filterIsInstance<TranscriptItem.Agent>().joinToString("\n") { it.text }.ifBlank { null }
}

/**
 * Las sesiones que son el turno de una persona en un debate: se ven dentro del debate, no como chats sueltos.
 * Las de un debate que ya no existe (huérfanas) se reconocen por el título que les pone el hub.
 */
fun List<SessionSummary>.withoutDebateSessions(debates: List<Debate>): List<SessionSummary> {
    val inDebates = debates.flatMapTo(HashSet()) { it.sessionIds.values }
    return filterNot { it.id in inDebates || sessionLabel(it).startsWith(DEBATE_TITLE) }
}

/** Prefijo del título de las sesiones de debate (hub: debate-service, `Debate: <tema>`). */
private const val DEBATE_TITLE = "Debate: "

