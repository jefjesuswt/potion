package dev.potion.ui

import dev.potion.shared.protocol.Actor
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.Evidence
import dev.potion.shared.protocol.EvidenceKind
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.Verdict
import dev.potion.shared.protocol.VerdictValue
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.board.StepState
import dev.potion.ui.board.attemptHistory
import dev.potion.ui.board.loopSteps
import dev.potion.ui.board.loopSummary
import dev.potion.ui.board.steerTarget
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class FeedbackLoopTest {
    private val rex = Actor.Session("s2", "rex")
    private val personas = listOf(PersonaSummary("rex", "Rex", "revisor", "haiku"))

    private fun card(status: CardStatus, evidence: Int = 0, vararg verdicts: VerdictValue) = Card(
        "c1", "/p", "t", "", status = status, assignees = emptyList(),
        evidence = List(evidence) { Evidence("e$it", "runs/e$it.log", EvidenceKind.Log, Actor.Human, 1) },
        verdicts = verdicts.mapIndexed { i, v -> Verdict("v$i", v, "r", emptyList(), rex, 1) },
        comments = emptyList(), createdAt = 1, updatedAt = 1,
    )

    private fun states(c: Card) = loopSteps(c).map { it.state }

    @Test fun enMarchaSinEvidenciaVaPorBuild() =
        assertEquals(listOf(StepState.Current, StepState.Todo, StepState.Todo, StepState.Todo), states(card(CardStatus.InProgress)))

    @Test fun unFailMarcaLaRevisionComoFallida() =
        assertEquals(listOf(StepState.Done, StepState.Done, StepState.Failed, StepState.Todo), states(card(CardStatus.InProgress, 2, VerdictValue.FAIL)))

    @Test fun verificadaSoloEsperaTuDone() =
        assertEquals(listOf(StepState.Done, StepState.Done, StepState.Done, StepState.Current), states(card(CardStatus.Verified, 6, VerdictValue.PASS)))

    @Test fun resumenDelLoopEnElTablero() {
        assertEquals("6 evidence · PASS by Rex", loopSummary(card(CardStatus.Verified, 6, VerdictValue.PASS), personas))
        assertEquals("3 evidence · waiting review", loopSummary(card(CardStatus.Review, 3), personas))
        assertEquals("attempt 2 · 1 FAIL", loopSummary(card(CardStatus.InProgress, 1, VerdictValue.FAIL), personas))
    }

    @Test fun historialDeIntentos() {
        assertNull(attemptHistory(card(CardStatus.InProgress), personas))
        assertEquals("Attempt 1: FAIL by Rex → Attempt 2: PASS by Rex", attemptHistory(card(CardStatus.Verified, 2, VerdictValue.FAIL, VerdictValue.PASS), personas))
    }

    private fun sess(id: String, state: SessionState) =
        SessionSummary(id, "kai", "/p", "Kai · $id", state, parentSessionId = null, createdAt = 1, updatedAt = 1)

    @Test fun steerSoloEnCursoConOwnerVivo() {
        val live = listOf(sess("s1", SessionState.Running))
        assertEquals("s1", steerTarget(card(CardStatus.InProgress).copy(ownerSessionId = "s1"), live)?.id)
        assertNull(steerTarget(card(CardStatus.InProgress).copy(ownerSessionId = "s1"), listOf(sess("s1", SessionState.Stopped))))
        assertNull(steerTarget(card(CardStatus.InProgress).copy(ownerSessionId = "s1"), listOf(sess("s1", SessionState.Error))))
        assertNull(steerTarget(card(CardStatus.InProgress), live))
        assertNull(steerTarget(card(CardStatus.Done).copy(ownerSessionId = "s1"), live))
        assertNull(steerTarget(card(CardStatus.Review).copy(ownerSessionId = "s1"), live))
    }
}
