package dev.potion.ui.playful

import dev.potion.shared.PlayfulMode
import dev.potion.shared.protocol.MemoryProposal
import dev.potion.shared.protocol.MemoryProposalDecision
import dev.potion.shared.protocol.MemoryProposalStatus
import dev.potion.ui.mascot.MascotAction
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** `docs/features/ludico.md`, fase 1: elegir la frase (modo × momento × clase) es una función pura. */
class ReactionPickerTest {
    @Test fun fullUsaLaVozDeLaClaseYLaAccion() {
        val pick = pickReaction(PlayfulMode.Full, ReactionMoment.MemorySaved, "worker")
        assertEquals(ReactionPick("Filed in my toolbox.", showMascot = true, action = MascotAction.Nod), pick)
        assertEquals("Checked twice.", pickReaction(PlayfulMode.Full, ReactionMoment.CardVerified, "verificador").text)
        assertEquals("Plan B, then.", pickReaction(PlayfulMode.Full, ReactionMoment.GatesFailed, "coordinador").text)
        assertEquals("Ready to advise.", pickReaction(PlayfulMode.Full, ReactionMoment.PersonaSaved, "revisor").text)
    }

    @Test fun fullSinPersonaORolPropioUsaLaBase() {
        assertEquals("Got it, I'll remember.", pickReaction(PlayfulMode.Full, ReactionMoment.MemorySaved, null).text)
        assertEquals("Got it, I'll remember.", pickReaction(PlayfulMode.Full, ReactionMoment.MemorySaved, "bardo").text)
        assertEquals("Now I know you a bit better.", pickReaction(PlayfulMode.Full, ReactionMoment.UserSaved, "worker").text)
    }

    @Test fun subtleEsLaBaseConMascotaQuieta() {
        val pick = pickReaction(PlayfulMode.Subtle, ReactionMoment.MemorySaved, "worker")
        assertEquals("Got it, I'll remember.", pick.text)
        assertTrue(pick.showMascot)
        assertNull(pick.action)
    }

    @Test fun offEsNeutraYSinMascota() {
        val pick = pickReaction(PlayfulMode.Off, ReactionMoment.MemorySaved, "worker")
        assertEquals(ReactionPick("Saved", showMascot = false, action = null), pick)
        assertEquals("Gates failed", pickReaction(PlayfulMode.Off, ReactionMoment.GatesFailed, null).text)
    }

    @Test fun cadaModoMomentoYClaseTieneFrase() {
        for (mode in PlayfulMode.entries) for (moment in ReactionMoment.entries) for (role in PLAYFUL_CLASSES + listOf(null, "bardo")) {
            val pick = pickReaction(mode, moment, role)
            assertTrue(pick.text.isNotBlank(), "$mode $moment $role")
            assertEquals(mode != PlayfulMode.Off, pick.showMascot)
            assertEquals(if (mode == PlayfulMode.Full) moment.action else null, pick.action)
        }
    }

    @Test fun unaPropuestaConReplacesEsUnaCompactacion() {
        fun proposal(replaces: List<String>) = MemoryProposal("p1", "kai", "s1", "line", "why", MemoryProposalStatus.Approved, 0L, replaces = replaces)
        assertEquals(ReactionMoment.LearningApproved, proposalMoment(MemoryProposalDecision.Approve, proposal(emptyList())))
        assertEquals(ReactionMoment.CompactionApproved, proposalMoment(MemoryProposalDecision.Approve, proposal(listOf("old"))))
        assertEquals(ReactionMoment.LearningRejected, proposalMoment(MemoryProposalDecision.Reject, proposal(listOf("old"))))
        assertEquals(PlayfulMode.Full, PlayfulMode.fromCode("FULL "))
        assertEquals(PlayfulMode.Subtle, PlayfulMode.fromCode(null))
    }
}
