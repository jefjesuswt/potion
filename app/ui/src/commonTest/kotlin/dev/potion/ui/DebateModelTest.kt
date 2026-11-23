package dev.potion.ui

import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.DebateEnd
import dev.potion.shared.protocol.DebateStatus
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.debate.debateLine
import dev.potion.ui.debate.toggleMember
import kotlin.test.Test
import kotlin.test.assertEquals

class DebateModelTest {
    private val personas = listOf(PersonaSummary("kai", "Kai", "worker", "m"), PersonaSummary("rex", "Rex", "revisor", "m"))
    private fun debate(status: DebateStatus, end: DebateEnd? = null) =
        Debate("d", "t", listOf("kai", "rex"), 10, emptyMap(), emptyList(), 1, if (status == DebateStatus.Running) "rex" else null, status, end, 0, 0)

    @Test fun elOrdenEsElDeLosToques() {
        assertEquals(listOf("rex", "kai"), toggleMember(toggleMember(emptyList(), "rex"), "kai"))
        assertEquals(listOf("kai"), toggleMember(listOf("rex", "kai"), "rex"))
    }

    @Test fun lineaDelDebate() {
        assertEquals("Round 2 · Rex is speaking · 0/10 turns", debateLine(debate(DebateStatus.Running), personas))
        assertEquals("Closed · Everyone else passed · 0 turns", debateLine(debate(DebateStatus.Closed, DebateEnd.OthersPassed), personas))
    }
}
