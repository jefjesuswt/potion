package dev.potion.desktop

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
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
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Estados 10 a 14 de docs/features/pipeline.md en Compose. */
@OptIn(ExperimentalTestApi::class)
class PipelinePolishTest {
    private val nova = PersonaSummary("nova", "Nova", "worker", "sonnet")
    private val red = GateRun(status = GateStatus.Failed, steps = listOf(GateStep("unit tests", GateStatus.Failed)), startedAt = 1)
    private val inProgressCard = Card(
        "c1", "/p", "Login validates the email", "", status = CardStatus.InProgress, ownerSessionId = "s1",
        assignees = listOf("nova"), evidence = emptyList(), verdicts = emptyList(), comments = emptyList(),
        gateRun = red, gateFailures = 3, createdAt = 1, updatedAt = 2,
    )

    @Test fun estado10LaTiraUsaTodoElAncho() = runComposeUiTest {
        val clean = inProgressCard.copy(gateRun = GateRun(GateStatus.Running, steps = emptyList(), startedAt = 1), gateFailures = 0)
        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(390.dp, 640.dp)) {
                    BoardScreen(listOf(clean), listOf(nova), BoardQuery(), {}, null, {}, null, {}, {}, { _, _ -> }, null, wide = false)
                }
            }
        }
        val strip = onNodeWithTag("pipeline_c1", useUnmergedTree = true).getBoundsInRoot()
        val build = onNodeWithTag("pipeline_step_build", useUnmergedTree = true).getBoundsInRoot()
        val done = onNodeWithTag("pipeline_step_done", useUnmergedTree = true).getBoundsInRoot()
        assertTrue(build.left - strip.left < 8.dp, "Build debe arrancar en el borde izquierdo de la tira")
        assertTrue(strip.right - done.right < 8.dp, "Done debe llegar al borde derecho sin aire sobrante")
    }

    @Test fun estado11MantenerPulsadoMuestraTooltipYSigueAbriendoAlTocar() = runComposeUiTest {
        var openedSession: String? = null
        val owner = SessionSummary("s1", "nova", "/p", "Nova · login", SessionState.Running, createdAt = 1, updatedAt = 2)
        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(400.dp, 640.dp)) {
                    BoardScreen(
                        listOf(inProgressCard), listOf(nova), BoardQuery(), {}, null, {}, null, {}, {}, { _, _ -> }, null, wide = false,
                        live = BoardLive(listOf(owner)) { openedSession = it },
                    )
                }
            }
        }
        onNodeWithTag("pipeline_step_gates", useUnmergedTree = true).performTouchInput { longClick() }
        onNodeWithTag("pipeline_step_tip").assertIsDisplayed()
        onNodeWithText("Gates · 3 failed").assertIsDisplayed()

        onNodeWithTag("pipeline_step_build", useUnmergedTree = true).performClick()
        assertEquals("s1", openedSession)
    }

    @Test fun estado12ActividadPorPasoYAnimacionDePasoActual() = runComposeUiTest {
        val owner = SessionSummary("s1", "nova", "/p", "Nova · login", SessionState.Running, createdAt = 1, updatedAt = 2)
        val reviewCard = inProgressCard.copy(
            id = "c2", status = CardStatus.Review, ownerSessionId = "s1",
            gateRun = GateRun(GateStatus.Passed, steps = emptyList(), startedAt = 1), gateFailures = 0,
        )
        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(400.dp, 640.dp)) {
                    BoardScreen(
                        listOf(reviewCard), listOf(nova), BoardQuery(), {}, null, {}, null, {}, {}, { _, _ -> }, null, wide = false,
                        live = BoardLive(listOf(owner)),
                    )
                }
            }
        }
        onNodeWithTag("pipeline_step_review", useUnmergedTree = true).assert(hasStateDescription("waiting"))
        onNodeWithTag("pipeline_step_done", useUnmergedTree = true).assert(hasStateDescription("idle"))
    }

    @Test fun estado12RunningConOwnerEnMarcha() = runComposeUiTest {
        val owner = SessionSummary("s1", "nova", "/p", "Nova · login", SessionState.Running, createdAt = 1, updatedAt = 2)
        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(400.dp, 640.dp)) {
                    BoardScreen(
                        listOf(inProgressCard), listOf(nova), BoardQuery(), {}, null, {}, null, {}, {}, { _, _ -> }, null, wide = false,
                        live = BoardLive(listOf(owner)),
                    )
                }
            }
        }
        onNodeWithTag("pipeline_step_build", useUnmergedTree = true).assert(hasStateDescription("running"))
        onNodeWithTag("pipeline_step_gates", useUnmergedTree = true).assert(hasStateDescription("idle"))
        onNodeWithTag("pipeline_step_review", useUnmergedTree = true).assert(hasStateDescription("idle"))
    }

    @Test fun estado1ReadyLlevaTiraConBuildPreparado() = runComposeUiTest {
        val ready = inProgressCard.copy(status = CardStatus.Ready, gateRun = null, gateFailures = 0, verdicts = emptyList(), ownerSessionId = null)
        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(400.dp, 640.dp)) {
                    BoardScreen(listOf(ready), listOf(nova), BoardQuery(), {}, null, {}, null, {}, {}, { _, _ -> }, null, wide = false)
                }
            }
        }
        onNodeWithTag("pipeline_step_build", useUnmergedTree = true).assert(hasStateDescription("ready"))
    }

    @Test fun estado13LaTarjetaTeNecesitaYDesapareceAlResolver() = runComposeUiTest {
        var card by mutableStateOf(
            inProgressCard.copy(
                status = CardStatus.Verified,
                gateRun = GateRun(GateStatus.Passed, steps = emptyList(), startedAt = 1),
                gateFailures = 0,
                verdicts = listOf(Verdict("v1", VerdictValue.PASS, "ok", emptyList(), Actor.Human, 3)),
            ),
        )
        var perms by mutableStateOf(emptySet<String>())
        var questions by mutableStateOf(emptySet<String>())

        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(400.dp, 640.dp)) {
                    BoardScreen(
                        listOf(card), listOf(nova), BoardQuery(), {}, null, {}, null, {}, {}, { _, _ -> }, null, wide = false,
                        live = BoardLive(pendingPermissionSessionIds = perms, pendingQuestionSessionIds = questions),
                    )
                }
            }
        }
        onNodeWithTag("card_needs_you", useUnmergedTree = true).assertIsDisplayed()
        onNodeWithText("Confirm it's done").assertIsDisplayed()

        card = inProgressCard
        questions = setOf("s1")
        onNodeWithText("Question for you").assertIsDisplayed()

        perms = setOf("s1")
        onNodeWithText("Permission pending").assertIsDisplayed()

        perms = emptySet()
        questions = emptySet()
        onNodeWithTag("card_needs_you", useUnmergedTree = true).assertDoesNotExist()
    }

    @Test fun estado14TableroEnMovilEstrechoNoDesborda() = runComposeUiTest {
        val blocked = inProgressCard.copy(
            status = CardStatus.Blocked,
            blockedReason = "Waiting on database credentials from the staging environment",
        )
        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(320.dp, 640.dp)) {
                    BoardScreen(listOf(blocked), listOf(nova), BoardQuery(), {}, null, {}, null, {}, {}, { _, _ -> }, null, wide = false)
                }
            }
        }
        val strip = onNodeWithTag("pipeline_c1", useUnmergedTree = true).getBoundsInRoot()
        val done = onNodeWithTag("pipeline_step_done", useUnmergedTree = true).getBoundsInRoot()
        assertTrue(strip.right <= 320.dp, "la tira no puede salirse de los 320dp del móvil (${strip.right})")
        assertTrue(done.right <= strip.right + 1.dp, "el último paso no puede salirse de la tira")
        onNodeWithTag("retries", useUnmergedTree = true).assertIsDisplayed()
    }
}
