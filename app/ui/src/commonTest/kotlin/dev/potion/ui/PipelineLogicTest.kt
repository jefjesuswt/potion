package dev.potion.ui

import dev.potion.shared.protocol.Actor
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.GateRun
import dev.potion.shared.protocol.GateStatus
import dev.potion.shared.protocol.GateStep
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.protocol.Verdict
import dev.potion.shared.protocol.VerdictValue
import dev.potion.ui.board.NeedsYouReason
import dev.potion.ui.board.PipeNode
import dev.potion.ui.board.PipeStep
import dev.potion.ui.board.StepActivity
import dev.potion.ui.board.StepState
import dev.potion.ui.board.cardNeedsYou
import dev.potion.ui.board.pipelineSteps
import dev.potion.ui.board.stepActivity
import dev.potion.ui.board.stepTooltip
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class PipelineLogicTest {
    private fun card(
        status: CardStatus = CardStatus.InProgress,
        ownerSessionId: String? = "s1",
        gateRun: GateRun? = null,
        gateFailures: Int = 0,
        verdicts: List<Verdict> = emptyList(),
    ) = Card(
        id = "c1",
        projectDir = "/p",
        title = "Login validates email",
        body = "",
        status = status,
        ownerSessionId = ownerSessionId,
        assignees = emptyList(),
        evidence = emptyList(),
        verdicts = verdicts,
        comments = emptyList(),
        gateRun = gateRun,
        gateFailures = gateFailures,
        createdAt = 1,
        updatedAt = 2,
    )

    private fun session(id: String, state: SessionState, title: String = "Nova · login") =
        SessionSummary(id, "nova", "/p", title, state, createdAt = 1, updatedAt = 2)

    private fun stepOf(c: Card, node: PipeNode): PipeStep = pipelineSteps(c).first { it.node == node }

    @Test fun stepActivityBuildEstados() {
        val c = card(CardStatus.InProgress, ownerSessionId = "s1")
        val build = stepOf(c, PipeNode.Build)
        assertEquals(StepActivity.Running, stepActivity(c, build, listOf(session("s1", SessionState.Running))))
        assertEquals(StepActivity.Running, stepActivity(c, build, listOf(session("s1", SessionState.Starting))))
        assertEquals(StepActivity.Waiting, stepActivity(c, build, listOf(session("s1", SessionState.Queued))))
        assertEquals(StepActivity.Waiting, stepActivity(c, build, listOf(session("s1", SessionState.WaitingPermission))))
        assertEquals(StepActivity.Idle, stepActivity(c, build, listOf(session("s1", SessionState.Idle))))

        val ready = card(CardStatus.Ready, ownerSessionId = null)
        assertEquals(StepActivity.Ready, stepActivity(ready, stepOf(ready, PipeNode.Build)))
        assertEquals(StepActivity.Idle, stepActivity(ready, stepOf(ready, PipeNode.Gates)))

        val blocked = card(CardStatus.Blocked)
        assertEquals(StepActivity.Waiting, stepActivity(blocked, stepOf(blocked, PipeNode.Build)))
    }

    @Test fun stepActivityGatesYReview() {
        val runningGates = card(gateRun = GateRun(GateStatus.Running, steps = listOf(GateStep("unit", GateStatus.Running)), startedAt = 1))
        assertEquals(StepActivity.Running, stepActivity(runningGates, stepOf(runningGates, PipeNode.Gates)))

        val pendingGates = card(gateRun = GateRun(GateStatus.Pending, steps = emptyList(), startedAt = 1))
        assertEquals(StepActivity.Waiting, stepActivity(pendingGates, stepOf(pendingGates, PipeNode.Gates)))

        val reviewCard = card(CardStatus.Review, gateRun = GateRun(GateStatus.Passed, steps = emptyList(), startedAt = 1))
        val reviewStep = stepOf(reviewCard, PipeNode.Review)
        assertEquals(StepActivity.Waiting, stepActivity(reviewCard, reviewStep, listOf(session("s1", SessionState.Idle))))
        assertEquals(
            StepActivity.Running,
            stepActivity(reviewCard, reviewStep, listOf(session("s2", SessionState.Running, title = "Review: Login validates email"))),
        )
        assertEquals(StepActivity.Idle, stepActivity(reviewCard, stepOf(reviewCard, PipeNode.Done)))
    }

    @Test fun stepActivityTransicionesDeUnaSolaVez() {
        val passed = card(CardStatus.Review, gateRun = GateRun(GateStatus.Passed, steps = emptyList(), startedAt = 1))
        val gatesDone = stepOf(passed, PipeNode.Gates)
        assertEquals(StepActivity.Idle, stepActivity(passed, gatesDone, previous = null))
        assertEquals(StepActivity.Idle, stepActivity(passed, gatesDone, previous = StepState.Done))
        assertEquals(StepActivity.Passed, stepActivity(passed, gatesDone, previous = StepState.Current))

        val failed = card(gateRun = GateRun(GateStatus.Failed, steps = emptyList(), startedAt = 1), gateFailures = 1)
        val gatesFailed = stepOf(failed, PipeNode.Gates)
        assertEquals(StepActivity.Idle, stepActivity(failed, gatesFailed, previous = null))
        assertEquals(StepActivity.Failed, stepActivity(failed, gatesFailed, previous = StepState.Current))
    }

    @Test fun stepTooltipTextosDelContrato() {
        val c = card(
            status = CardStatus.InProgress,
            gateRun = GateRun(GateStatus.Failed, steps = listOf(GateStep("unit tests", GateStatus.Failed)), startedAt = 1),
            gateFailures = 3,
        )
        val owner = listOf(session("s1", SessionState.Running))
        assertEquals("Build · in progress", stepTooltip(c, stepOf(c, PipeNode.Build), owner))
        assertEquals("Gates · 3 failed", stepTooltip(c, stepOf(c, PipeNode.Gates), owner))
        assertEquals("Done · pending", stepTooltip(c, stepOf(c, PipeNode.Done), owner))

        val review = card(CardStatus.Review, gateRun = GateRun(GateStatus.Passed, steps = emptyList(), startedAt = 1))
        assertEquals("Review · waiting for a reviewer", stepTooltip(review, stepOf(review, PipeNode.Review)))
        val verified = card(CardStatus.Verified, verdicts = listOf(Verdict("v1", VerdictValue.PASS, "ok", emptyList(), Actor.Human, 3)))
        assertEquals("Done · waiting for confirmation", stepTooltip(verified, stepOf(verified, PipeNode.Done)))
    }

    @Test fun cardNeedsYouMotivosYPrioridad() {
        val inProgress = card(CardStatus.InProgress, ownerSessionId = "s1")
        assertNull(cardNeedsYou(inProgress, listOf(session("s1", SessionState.Running))))

        assertEquals(
            NeedsYouReason.Permission,
            cardNeedsYou(inProgress, listOf(session("s1", SessionState.WaitingPermission))),
        )
        assertEquals(
            NeedsYouReason.Permission,
            cardNeedsYou(inProgress, pendingPermissionSessionIds = setOf("s1")),
        )
        assertEquals(
            NeedsYouReason.Question,
            cardNeedsYou(inProgress, pendingQuestionSessionIds = setOf("s1")),
        )
        val verified = card(CardStatus.Verified, ownerSessionId = "s1")
        assertEquals(NeedsYouReason.ConfirmDone, cardNeedsYou(verified))
        assertEquals(
            NeedsYouReason.Permission,
            cardNeedsYou(verified, pendingPermissionSessionIds = setOf("s1"), pendingQuestionSessionIds = setOf("s1")),
        )
        assertNull(cardNeedsYou(card(CardStatus.Done, ownerSessionId = "s1")))
    }
}
