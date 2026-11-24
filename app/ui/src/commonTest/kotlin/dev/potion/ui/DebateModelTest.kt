package dev.potion.ui

import dev.potion.shared.protocol.DEBATE_HUMAN_ID
import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.DebateEnd
import dev.potion.shared.protocol.DebateStatus
import dev.potion.shared.protocol.DebateTurn
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionEvent.TurnEnd.Outcome
import dev.potion.shared.protocol.SessionEvent.UserMessage.Mode
import dev.potion.shared.transcript.Transcript
import dev.potion.shared.transcript.TranscriptItem
import dev.potion.ui.debate.debateDraft
import dev.potion.ui.debate.debateLine
import dev.potion.ui.debate.withoutDebateSessions
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.debate.filterDebates
import dev.potion.ui.debate.label
import dev.potion.ui.debate.personaTurnCount
import dev.potion.ui.debate.toggleMember
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class DebateModelTest {
    private val personas = listOf(PersonaSummary("kai", "Kai", "worker", "m"), PersonaSummary("rex", "Rex", "revisor", "m"))
    private fun debate(status: DebateStatus, end: DebateEnd? = null, id: String = "d", topic: String = "t", ids: List<String> = listOf("kai", "rex")) =
        Debate(id, topic, ids, 10, emptyMap(), emptyList(), 1, if (status == DebateStatus.Running) "rex" else null, status, end, 0, 0)

    @Test fun elBorradorEsLoQueVaDiciendoEnSuTurno() {
        val prev = listOf(
            TranscriptItem.User("u1", "turno 1", Mode.Queue, 0), TranscriptItem.Agent("a1", "dicho antes", false, 1),
            TranscriptItem.TurnEnded("e1", Outcome.Success, 0.0, 2),
        )
        val now = prev + TranscriptItem.User("u2", "turno 2", Mode.Queue, 3) +
            TranscriptItem.Agent("a2", "Primera parte", false, 4) + TranscriptItem.Agent("a3", "y sigo escrib", true, 5)
        assertEquals("Primera parte\ny sigo escrib", debateDraft(Transcript(now)))
        assertNull(debateDraft(Transcript(prev)), "turno cerrado: el texto ya es un turno del debate")
        assertNull(debateDraft(Transcript(prev + TranscriptItem.User("u2", "turno 2", Mode.Queue, 3))), "aún no ha dicho nada")
        assertNull(debateDraft(Transcript.Empty))
    }

    @Test fun lasSesionesDeUnDebateNoSonChatsSueltos() {
        fun s(id: String) = SessionSummary(id, "kai", "/p", id, SessionState.Idle, createdAt = 0, updatedAt = 0)
        val d = debate(DebateStatus.Closed, DebateEnd.User).copy(sessionIds = mapOf("kai" to "s-deb-kai", "rex" to "s-deb-rex"))
        assertEquals(listOf("s-chat"), listOf(s("s-chat"), s("s-deb-kai"), s("s-deb-rex")).withoutDebateSessions(listOf(d)).map { it.id })
    }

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
