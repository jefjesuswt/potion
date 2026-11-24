package dev.potion.desktop

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.runComposeUiTest
import dev.potion.shared.protocol.Actor
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.GateRun
import dev.potion.shared.protocol.GateStatus
import dev.potion.shared.protocol.GateStep
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.protocol.Verdict
import dev.potion.shared.protocol.VerdictValue
import dev.potion.ui.board.BoardLive
import dev.potion.ui.board.BoardQuery
import dev.potion.ui.board.BoardScreen
import dev.potion.ui.board.PipeNode
import dev.potion.ui.board.RetryLevel
import dev.potion.ui.board.StepState
import dev.potion.ui.board.pipelineSteps
import dev.potion.ui.board.retries
import dev.potion.ui.board.retryLevel
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test
import kotlin.test.assertEquals

/** D1: la tira del pipeline en el tile, el badge de reintentos y a dónde lleva cada nodo. */
@OptIn(ExperimentalTestApi::class)
class PipelineTest {
    private val red = GateRun(status = GateStatus.Failed, steps = listOf(GateStep("unit tests", GateStatus.Failed)), startedAt = 1)
    private val card = Card(
        "c1", "/p", "Login validates the email", "", status = CardStatus.InProgress, ownerSessionId = "s1",
        assignees = emptyList(), evidence = emptyList(), verdicts = emptyList(), comments = emptyList(),
        gateRun = red, gateFailures = 3, createdAt = 1, updatedAt = 2,
    )
    private fun fail(id: String) = Verdict(id, VerdictValue.FAIL, "no", emptyList(), Actor.Human, 3)

    private fun states(c: Card) = pipelineSteps(c).associate { it.node to it.state }

    @Test fun gatesRojosEnCurso() {
        assertEquals(
            mapOf(PipeNode.Build to StepState.Current, PipeNode.Gates to StepState.Failed, PipeNode.Review to StepState.Todo, PipeNode.Done to StepState.Todo),
            states(card),
        )
        val passed = card.copy(status = CardStatus.Review, gateRun = red.copy(status = GateStatus.Passed), gateFailures = 0)
        assertEquals(listOf(StepState.Done, StepState.Done, StepState.Current, StepState.Todo), pipelineSteps(passed).map { it.state })
        val rejected = passed.copy(status = CardStatus.InProgress, verdicts = listOf(fail("v1")))
        assertEquals(StepState.Failed, states(rejected)[PipeNode.Review])
        assertEquals(StepState.Failed, states(card.copy(status = CardStatus.Blocked))[PipeNode.Build])
    }

    @Test fun reintentosCuentanGatesYFailsDesdeElUltimoPass() {
        assertEquals(3, retries(card))
        val pass = Verdict("v2", VerdictValue.PASS, "ok", emptyList(), Actor.Human, 4)
        assertEquals(1, retries(card.copy(gateFailures = 0, verdicts = listOf(fail("v0"), pass, fail("v3")))))
        assertEquals(RetryLevel.None, retryLevel(0))
        assertEquals(RetryLevel.Warn, retryLevel(2))
        assertEquals(RetryLevel.Alert, retryLevel(3))
    }

    @Test fun elTileMuestraElBadgeYBuildAbreElChatDelOwner() = runComposeUiTest {
        var openedSession: String? = null
        var openedCard: String? = null
        val owner = SessionSummary("s1", "nova", "/p", "Nova · login", SessionState.Running, createdAt = 1, updatedAt = 2)
        val nova = PersonaSummary("nova", "Nova", "worker", "glm")
        setContent {
            PotionTheme(dark = true) {
                BoardScreen(
                    listOf(card), listOf(nova), BoardQuery(), {}, null, {}, null, { openedCard = it.id }, {}, { _, _ -> }, null, wide = false,
                    live = BoardLive(listOf(owner)) { openedSession = it },
                )
            }
        }
        onNodeWithTag("retries", useUnmergedTree = true).assertIsDisplayed()
        onNodeWithContentDescription("3 retries", useUnmergedTree = true).assertIsDisplayed()
        onNodeWithContentDescription("Build: current", useUnmergedTree = true).performClick()
        assertEquals("s1", openedSession)
        onNodeWithContentDescription("Gates: failed", useUnmergedTree = true).performClick()
        assertEquals("c1", openedCard)
    }
}
