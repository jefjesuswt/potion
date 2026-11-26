package dev.potion.desktop

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.PlanAuthor
import dev.potion.shared.protocol.PlanComment
import dev.potion.shared.protocol.PlanReview
import dev.potion.shared.protocol.PlanStatus
import dev.potion.shared.protocol.PlanVersionMeta
import dev.potion.ui.plan.PlanActions
import dev.potion.ui.plan.PlanCard
import dev.potion.ui.plan.PlanReviewView
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test
import kotlin.test.assertEquals

/** El plan en el móvil (docs/features/plan-review.md, estados M1–M5), a 380 dp de ancho. */
@OptIn(ExperimentalTestApi::class)
class PlanReviewTest {
    private val v1 = "# Add a README\n\n1. Write the intro.\n\n2. List the commands."
    private val v2 = "# Add a README\n\n1. Write the intro with the purpose.\n\n2. List the commands.\n\n3. Add a license."

    private fun plan(status: PlanStatus = PlanStatus.Pending, awaiting: Boolean = true) = PlanReview(
        "plan-1", "s-1", "kai", "/p", "Add a README", status, awaiting,
        listOf(PlanVersionMeta(1, PlanAuthor.Agent, 1), PlanVersionMeta(2, PlanAuthor.Agent, 2)),
        listOf(
            PlanComment("c-1", 1, 1, "1. Write the intro.", "Say what it is for", 1, sent = true),
            PlanComment("c-2", 2, 3, "3. Add a license.", "We use MIT", 2, sent = false),
        ),
        1, 2,
    )

    private val calls = mutableListOf<String>()
    private val actions = PlanActions(
        loadVersion = { if (it == 1) v1 else v2 },
        comment = { v, b, _, t -> calls += "comment v$v b$b $t" },
        deleteComment = { calls += "delete $it" },
        edit = { calls += "edit" },
        approve = { calls += "approve" },
        requestChanges = { calls += "changes" },
    )

    @Test fun tocarUnBloqueOfreceComentarYElComentarioQuedaDebajo() = runComposeUiTest {
        setContent {
            PotionTheme(dark = true) {
                Surface(Modifier.width(380.dp).fillMaxSize(), color = Potion.colors.surface) {
                    PlanReviewView(plan(), actions, onBack = { calls += "back" }, modifier = Modifier.padding(16.dp))
                }
            }
        }
        waitForIdle()
        onNodeWithText("Waiting for your review").assertIsDisplayed()
        onNodeWithText("We use MIT").assertIsDisplayed()
        onNodeWithText("Say what it is for").assertIsDisplayed() // v1, bajo "From v1"
        onNodeWithText("Request changes (1)").assertIsDisplayed()
        // Sin hover: el botón solo aparece al tocar un bloque sin comentarios.
        onNodeWithTag("plan_comment_btn_1").assertDoesNotExist()
        onNodeWithTag("plan_comment_add_3").assertExists()
        onNodeWithTag("plan_block_1").performClick()
        onNodeWithTag("plan_comment_btn_1").performClick()
        onNodeWithTag("plan_comment_field").performTextInput("Mention the purpose")
        onNodeWithTag("plan_comment_send").performClick()
        onNodeWithTag("plan_approve").performClick()
        onNodeWithTag("plan_request_changes").performClick()
        onNodeWithText("‹ Agent").performClick()
        assertEquals(listOf("comment v2 b1 Mention the purpose", "approve", "changes", "back"), calls)
    }

    @Test fun compareMuestraLoQueCambio() = runComposeUiTest {
        setContent { PotionTheme(dark = true) { Surface(Modifier.width(380.dp)) { PlanReviewView(plan(), actions, onBack = {}) } } }
        waitForIdle()
        onNodeWithText("Compare with v1").performClick()
        onNodeWithText("v1 → v2: 3 lines added, 1 removed").assertIsDisplayed()
        onNodeWithTag("plan_diff").assertExists()
    }

    @Test fun sinEsperaNoSePuedeDecidirYLaTarjetaAbreElPlan() = runComposeUiTest {
        var opened = 0
        setContent {
            PotionTheme(dark = true) {
                Surface(Modifier.width(380.dp)) {
                    androidx.compose.foundation.layout.Column {
                        PlanCard(plan(PlanStatus.Approved, awaiting = false), onOpen = { opened++ })
                        PlanReviewView(plan(PlanStatus.Approved, awaiting = false), actions, onBack = {})
                    }
                }
            }
        }
        waitForIdle()
        onNodeWithText("Plan approved").assertIsDisplayed()
        onNodeWithText("Review plan").performClick()
        assertEquals(1, opened)
        onNodeWithTag("plan_approve").assertIsNotEnabled()
        onNodeWithText("Edit").assertDoesNotExist()
    }
}
