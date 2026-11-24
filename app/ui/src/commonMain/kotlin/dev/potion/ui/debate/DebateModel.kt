package dev.potion.ui.debate

import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.DebateEnd
import dev.potion.shared.protocol.DebateStatus
import dev.potion.shared.protocol.PersonaSummary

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
