package dev.potion.ui

import dev.potion.shared.protocol.DEBATE_HUMAN_ID
import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.DebateEnd
import dev.potion.shared.protocol.DebateStatus
import dev.potion.shared.protocol.DebateTurn
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.debate.debateLine
import dev.potion.ui.debate.filterDebates
import dev.potion.ui.debate.label
import dev.potion.ui.debate.personaTurnCount
import dev.potion.ui.debate.toggleMember
import kotlin.test.Test
import kotlin.test.assertEquals

class DebateModelTest {
    private val personas = listOf(PersonaSummary("kai", "Kai", "worker", "m"), PersonaSummary("rex", "Rex", "revisor", "m"))
    private fun debate(status: DebateStatus, end: DebateEnd? = null, id: String = "d", topic: String = "t", ids: List<String> = listOf("kai", "rex")) =
        Debate(id, topic, ids, 10, emptyMap(), emptyList(), 1, if (status == DebateStatus.Running) "rex" else null, status, end, 0, 0)

    @Test fun elOrdenEsElDeLosToques() {
        assertEquals(listOf("rex", "kai"), toggleMember(toggleMember(emptyList(), "rex"), "kai"))
        assertEquals(listOf("kai"), toggleMember(listOf("rex", "kai"), "rex"))
    }

    @Test fun lineaDelDebate() {
        assertEquals("Round 2 · Rex is speaking", debateLine(debate(DebateStatus.Running), personas))
        assertEquals("Closed · Everyone else passed", debateLine(debate(DebateStatus.Closed, DebateEnd.OthersPassed), personas))
    }

    @Test fun busquedaFiltraDebatesPorTemaOParticipante() {
        val ada = PersonaSummary("ada", "Ada", "coordinador", "m")
        val all = personas + ada
        val d1 = debate(DebateStatus.Running, id = "d1", topic = "SQLite vs Postgres", ids = listOf("kai", "rex"))
        val d2 = debate(DebateStatus.Closed, DebateEnd.User, id = "d2", topic = "Release checklist", ids = listOf("ada", "kai"))
        val list = listOf(d1, d2)
        assertEquals(listOf("d1", "d2"), filterDebates(list, all, " ").map { it.id })
        assertEquals(listOf("d1"), filterDebates(list, all, "postgres").map { it.id })
        assertEquals(listOf("d2"), filterDebates(list, all, "ADA").map { it.id })
        assertEquals(listOf("d1", "d2"), filterDebates(list, all, "kai").map { it.id })
        assertEquals(emptyList(), filterDebates(list, all, "ninguno"))
    }

    @Test fun turnosHumanosNoConsumenTurnosDePersonasYReinicioEsClaro() {
        val d = debate(DebateStatus.Running).copy(
            turns = listOf(
                DebateTurn("kai", 0, "Hola", false, 1),
                DebateTurn(DEBATE_HUMAN_ID, 0, "Fijaos en el coste", false, 2),
                DebateTurn("rex", 0, "Cierto", false, 3),
            ),
        )
        assertEquals(2, d.personaTurnCount())
        assertEquals("Round 2 · Rex is speaking", debateLine(d, personas))
        assertEquals("Hub restarted · write to continue", DebateEnd.Interrupted.label())
    }
}
