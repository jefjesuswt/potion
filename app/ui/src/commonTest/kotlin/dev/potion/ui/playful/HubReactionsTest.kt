package dev.potion.ui.playful

import dev.potion.shared.protocol.Actor
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.GateRun
import dev.potion.shared.protocol.GateStatus
import dev.potion.shared.protocol.Routine
import dev.potion.shared.protocol.RoutineRunStatus
import dev.potion.shared.protocol.RoutineSchedule
import dev.potion.shared.protocol.Verdict
import dev.potion.shared.protocol.VerdictValue
import kotlin.test.Test
import kotlin.test.assertEquals

/** «Cuándo salta cada momento» (`docs/features/ludico.md`): solo transiciones vistas en vivo. */
class HubReactionsTest {
    private fun card(status: CardStatus = CardStatus.Review, gate: GateRun? = null, verdicts: List<Verdict> = emptyList()) = Card(
        id = "c1", projectDir = "/p", title = "T", body = "", status = status, assignees = listOf("kai", "ada"),
        evidence = emptyList(), verdicts = verdicts, comments = emptyList(), gateRun = gate, createdAt = 0L, updatedAt = 0L,
    )

    private fun run(status: GateStatus, startedAt: Long = 1L, only: String? = null) = GateRun(status, only = only, steps = emptyList(), startedAt = startedAt)

    private val pass = Verdict("v1", VerdictValue.PASS, "ok", emptyList(), Actor.Session("s9", "vera"), 5L)

    @Test fun tarjetaVerificadaReaccionaConQuienDioElVeredicto() {
        assertEquals(listOf(HubMoment(ReactionMoment.CardVerified, "vera")), boardMoments(listOf(card()), listOf(card(CardStatus.Verified, verdicts = listOf(pass)))))
        val human = pass.copy(by = Actor.Human)
        assertEquals(listOf(HubMoment(ReactionMoment.CardVerified, null)), boardMoments(listOf(card()), listOf(card(CardStatus.Verified, verdicts = listOf(human)))))
    }

    @Test fun primeraCargaYSinCambioNoReaccionan() {
        assertEquals(emptyList(), boardMoments(emptyList(), listOf(card(CardStatus.Verified, gate = run(GateStatus.Passed)))))
        val verified = card(CardStatus.Verified, gate = run(GateStatus.Passed))
        assertEquals(emptyList(), boardMoments(listOf(verified), listOf(verified)))
    }

    @Test fun gatesCompletosDesdeRunningODesdeOtraPasada() {
        val before = listOf(card(gate = run(GateStatus.Running)))
        assertEquals(listOf(HubMoment(ReactionMoment.GatesPassed, "kai")), boardMoments(before, listOf(card(gate = run(GateStatus.Passed)))))
        assertEquals(listOf(HubMoment(ReactionMoment.GatesFailed, "kai")), boardMoments(before, listOf(card(gate = run(GateStatus.Failed)))))
        val passed = listOf(card(gate = run(GateStatus.Passed)))
        assertEquals(listOf(HubMoment(ReactionMoment.GatesFailed, "kai")), boardMoments(passed, listOf(card(gate = run(GateStatus.Failed, startedAt = 2L)))))
    }

    @Test fun unGateSueltoOLaMismaPasadaNoReaccionan() {
        val before = listOf(card(gate = run(GateStatus.Running, only = "lint")))
        assertEquals(emptyList(), boardMoments(before, listOf(card(gate = run(GateStatus.Passed, only = "lint")))))
        val passed = listOf(card(gate = run(GateStatus.Passed)))
        assertEquals(emptyList(), boardMoments(passed, listOf(card(gate = run(GateStatus.Passed)))))
    }

    private fun routine(status: RoutineRunStatus?, lastRunAt: Long? = 1L) = Routine(
        id = "r1", name = "Daily", personaId = "kai", prompt = "go", schedule = RoutineSchedule.Daily(9, 0), enabled = true,
        lastRunAt = lastRunAt, lastStatus = status, createdAt = 0L, updatedAt = 0L,
    )

    @Test fun rutinaTerminadaBien() {
        val done = listOf(HubMoment(ReactionMoment.RoutineDone, "kai"))
        assertEquals(done, routineMoments(listOf(routine(RoutineRunStatus.Running)), listOf(routine(RoutineRunStatus.Success))))
        assertEquals(done, routineMoments(listOf(routine(RoutineRunStatus.Success)), listOf(routine(RoutineRunStatus.Success, lastRunAt = 2L))))
        assertEquals(emptyList(), routineMoments(listOf(routine(RoutineRunStatus.Success)), listOf(routine(RoutineRunStatus.Success))))
        assertEquals(emptyList(), routineMoments(listOf(routine(RoutineRunStatus.Running)), listOf(routine(RoutineRunStatus.Error))))
        assertEquals(emptyList(), routineMoments(emptyList(), listOf(routine(RoutineRunStatus.Success))))
    }
}
