package dev.potion.desktop

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.runComposeUiTest
import dev.potion.shared.protocol.Actor
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.Evidence
import dev.potion.shared.protocol.EvidenceKind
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
import dev.potion.ui.board.CardDetail
import dev.potion.ui.board.MoveRejection
import dev.potion.ui.board.PipeNode
import dev.potion.ui.board.RetryLevel
import dev.potion.ui.board.StepState
import dev.potion.ui.board.canMarkDone
import dev.potion.ui.board.cardNeedsYou
import dev.potion.ui.board.NeedsYouReason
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

    /** 6b26367e: review con PASS de otra sesión con evidencia pide tu «Mark done». */
    @Test fun reviewConPassDeAgentePideConfirmarYMuestraMarkDone() {
        val other = Actor.Session("s-rev", "rex")
        val ev = Evidence("e1", "/p/gates.log", EvidenceKind.Log, other, 1)
        val pass = Verdict("v1", VerdictValue.PASS, "pasa", listOf("e1"), other, 2)
        val review = card.copy(status = CardStatus.Review, ownerSessionId = "s-owner", evidence = listOf(ev), verdicts = listOf(pass), gateFailures = 0, gateRun = null)
        assertEquals(NeedsYouReason.ConfirmDone, cardNeedsYou(review))
        assertEquals(true, canMarkDone(review))
        // Sin PASS no hay done directo; el PASS del owner tampoco te necesita.
        assertEquals(null, cardNeedsYou(card.copy(status = CardStatus.Review, verdicts = emptyList())))
        assertEquals(false, canMarkDone(card.copy(status = CardStatus.Review, verdicts = emptyList())))
        val ownerPass = review.copy(verdicts = listOf(pass.copy(by = Actor.Session("s-owner", "kai"))))
        assertEquals(null, cardNeedsYou(ownerPass))
        assertEquals(false, canMarkDone(ownerPass))
        // FAIL como último veredicto: sin botón; PASS sin evidencia: sin botón (el hub lo rechazaría).
        val failLast = review.copy(verdicts = listOf(pass, Verdict("v2", VerdictValue.FAIL, "roto", emptyList(), other, 3)))
        assertEquals(false, canMarkDone(failLast))
        assertEquals(null, cardNeedsYou(failLast))
        assertEquals(false, canMarkDone(review.copy(verdicts = listOf(pass.copy(evidenceIds = emptyList())))))
    }

    @Test fun elDetalleEnReviewConPassMuestraMarkDoneConTag() = runComposeUiTest {        var movedTo: CardStatus? = null
        val other = Actor.Session("s-rev", "rex")
        val ev = Evidence("e1", "/p/gates.log", EvidenceKind.Log, other, 1)
        val review = card.copy(status = CardStatus.Review, ownerSessionId = "s-owner", evidence = listOf(ev), gateFailures = 0, gateRun = null, verdicts = listOf(Verdict("v1", VerdictValue.PASS, "pasa", listOf("e1"), other, 2)))
        setContent {
            PotionTheme(dark = true) {
                CardDetail(review, emptyList(), onClose = {}, onMove = { movedTo = it }, onComment = { _, _ -> }, onOpenEvidence = {}, onReview = {}, searchFiles = { emptyList() })
            }
        }
        onNodeWithTag("mark_done_btn", useUnmergedTree = true).assertIsDisplayed()
        onNodeWithTag("mark_done_btn", useUnmergedTree = true).performClick()
        assertEquals(CardStatus.Done, movedTo)
    }

    /** 6b26367e (punto 2 de Gum): con PASS del owner o sin evidencia no hay botón. */
    @Test fun elDetalleEnReviewConPassDelOwnerNoMuestraMarkDone() = runComposeUiTest {
        val other = Actor.Session("s-rev", "rex")
        val ev = Evidence("e1", "/p/gates.log", EvidenceKind.Log, other, 1)
        val ownerPass = Verdict("v1", VerdictValue.PASS, "pasa", listOf("e1"), Actor.Session("s-owner", "kai"), 2)
        val review = card.copy(status = CardStatus.Review, ownerSessionId = "s-owner", evidence = listOf(ev), gateFailures = 0, gateRun = null, verdicts = listOf(ownerPass))
        setContent {
            PotionTheme(dark = true) {
                CardDetail(review, emptyList(), onClose = {}, onMove = {}, onComment = { _, _ -> }, onOpenEvidence = {}, onReview = {}, searchFiles = { emptyList() })
            }
        }
        onAllNodesWithTag("mark_done_btn", useUnmergedTree = true).assertCountEquals(0)
    }

    /** Estado 15: el rechazo del hub enseña su motivo en el tablero. */
    @Test fun elRechazoDelHubMuestraSuMotivo() = runComposeUiTest {
        setContent {
            PotionTheme(dark = true) {
                BoardScreen(
                    listOf(card), emptyList(), BoardQuery(), {}, MoveRejection("Login", CardStatus.Done, "needs_pass", "Needs a PASS verdict"), {}, null, {}, {}, { _, _ -> }, null, wide = false,
                    live = BoardLive(emptyList()),
                )
            }
        }
        onNodeWithText("Needs a PASS verdict", substring = true).assertIsDisplayed()
        onNodeWithText("needs_pass", substring = true).assertIsDisplayed()
    }
}
