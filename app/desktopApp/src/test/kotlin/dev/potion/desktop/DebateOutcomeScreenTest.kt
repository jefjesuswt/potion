package dev.potion.desktop

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.CardsDraft
import dev.potion.shared.protocol.ChooseDraft
import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.DebateGoal
import dev.potion.shared.protocol.DebateOutcome
import dev.potion.shared.protocol.DebateOutcomeApplied
import dev.potion.shared.protocol.DebateOutcomeStatus
import dev.potion.shared.protocol.DebateStatus
import dev.potion.shared.protocol.DraftCard
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.ui.debate.DebateItem
import dev.potion.ui.debate.DebateScreen
import dev.potion.ui.debate.OutcomeActions
import dev.potion.ui.debate.OutcomeDraft
import dev.potion.ui.theme.PotionTheme
import kotlinx.serialization.json.JsonObject
import kotlin.test.Test
import kotlin.test.assertEquals

/** Estados 2 a 9 de docs/features/debates.md en la sala de un debate con objetivo. */
@OptIn(ExperimentalTestApi::class)
class DebateOutcomeScreenTest {
    private val personas = listOf(PersonaSummary("ada", "Ada", "coordinador", "m"), PersonaSummary("kai", "Kai", "worker", "m"))
    private val choose = DebateGoal.Choose("Which database?", listOf("SQLite", "Postgres"))
    private val chooseDraft = ProtocolJson.encodeToJsonElement(ChooseDraft.serializer(), ChooseDraft(0, listOf("Bundled in Bun"), emptyList())) as JsonObject

    private fun debate(status: DebateOutcomeStatus?, goal: DebateGoal = choose, draft: JsonObject? = chooseDraft, applied: DebateOutcomeApplied? = null, raw: String? = null) = Debate(
        "d1", "Which database?", listOf("ada", "kai"), 10, emptyMap(), emptyList(), 2,
        if (status == null) "kai" else null, if (status == null) DebateStatus.Running else DebateStatus.Closed, null, 0, 0,
        goal = goal, moderatorId = "ada",
        outcome = status?.let { DebateOutcome(it, draft, raw, raw?.let { "Not valid JSON" }, applied, "ada", 1) },
    )

    private class Fake : OutcomeActions {
        val calls = mutableListOf<String>()
        var saveError: String? = null
        override fun approve() { calls += "approve" }
        override fun discard() { calls += "discard" }
        override fun redraft() { calls += "redraft" }
        override fun openBoard() { calls += "board" }
        override suspend fun save(draft: OutcomeDraft): String? { calls += "save"; return saveError }
    }

    private fun show(d: Debate, fake: Fake, closes: MutableList<Boolean> = mutableListOf()) = @androidx.compose.runtime.Composable {
        PotionTheme(dark = false) { Box(Modifier.size(420.dp, 1600.dp)) { DebateScreen(d, personas, {}, { closes += it }, null, outcomeActions = fake) } }
    }

    /** Estados 2 y 9: el objetivo arriba, y cerrar se puede hacer sin pedir resultado. */
    @Test fun runningShowsTheGoalAndCanCloseWithoutResult() = runComposeUiTest {
        val closes = mutableListOf<Boolean>()
        setContent(show(debate(null), Fake(), closes))
        onNodeWithTag("debate_goal_banner").assertIsDisplayed()
        onNodeWithText("Choose between options").assertIsDisplayed()
        onNodeWithText("2. Postgres").assertIsDisplayed()
        onNodeWithTag("debate_close").performClick()
        onNodeWithTag("debate_close_no_result").performClick()
        assertEquals(listOf(false), closes)
    }

    /** Estado 3. */
    @Test fun draftingShowsTheModeratorWriting() = runComposeUiTest {
        setContent(show(debate(DebateOutcomeStatus.Drafting, draft = null), Fake()))
        onNodeWithTag("debate_outcome_drafting").performScrollTo().assertIsDisplayed()
        onNodeWithText("Ada is drafting the result…").assertIsDisplayed()
    }

    /** Estados 4 y 5: la propuesta se aprueba o se edita; el error del hub se queda junto al editor. */
    @Test fun proposedApprovesAndEditsWithTheHubError() = runComposeUiTest {
        val fake = Fake()
        setContent(show(debate(DebateOutcomeStatus.Proposed), fake))
        onNodeWithTag("debate_outcome").performScrollTo().assertIsDisplayed()
        onNodeWithText("SQLite").assertIsDisplayed()
        onNodeWithTag("debate_outcome_approve").performScrollTo().performClick()
        onNodeWithTag("debate_outcome_edit").performClick()
        onNodeWithTag("debate_outcome_winner_1").performScrollTo().performClick()
        fake.saveError = "reasons: at least one"
        onNodeWithTag("debate_outcome_save").performScrollTo().performClick()
        waitForIdle()
        onNodeWithTag("debate_outcome_error").performScrollTo().assertIsDisplayed()
        fake.saveError = null
        onNodeWithTag("debate_outcome_save").performScrollTo().performClick()
        waitForIdle()
        onNodeWithTag("debate_outcome_approve").performScrollTo().assertIsDisplayed()
        assertEquals(listOf("approve", "save", "save"), fake.calls)
    }

    /** Estado 6: tarjetas añadidas, con enlace al tablero. */
    @Test fun approvedCardsLinkToTheBoard() = runComposeUiTest {
        val fake = Fake()
        val cards = ProtocolJson.encodeToJsonElement(CardsDraft.serializer(), CardsDraft(listOf(DraftCard("A", "a"), DraftCard("B", "b")))) as JsonObject
        setContent(show(debate(DebateOutcomeStatus.Approved, DebateGoal.Cards("What work?"), cards, DebateOutcomeApplied(cardIds = listOf("c1", "c2"))), fake))
        onNodeWithTag("debate_outcome_applied").performScrollTo().assertIsDisplayed()
        onNodeWithText("2 cards added to Backlog").assertIsDisplayed()
        onNodeWithTag("debate_outcome_open_board").performScrollTo().performClick()
        assertEquals(listOf("board"), fake.calls)
    }

    /** Estados 7 y 8: descartado o fallido, se puede pedir otra redacción; lo crudo va plegado. */
    @Test fun discardedAndFailedCanDraftAgain() = runComposeUiTest {
        val fake = Fake()
        var d by androidx.compose.runtime.mutableStateOf(debate(DebateOutcomeStatus.Discarded))
        setContent { PotionTheme(dark = false) { Box(Modifier.size(420.dp, 1600.dp)) { DebateScreen(d, personas, {}, {}, null, outcomeActions = fake) } } }
        onNodeWithTag("debate_outcome_discarded").performScrollTo().assertIsDisplayed()
        onNodeWithTag("debate_outcome_redraft").performScrollTo().performClick()
        d = debate(DebateOutcomeStatus.Failed, draft = null, raw = "{oops")
        waitForIdle()
        onNodeWithTag("debate_outcome_failed").performScrollTo().assertIsDisplayed()
        onNodeWithText("{oops").assertDoesNotExist()
        onNodeWithTag("debate_outcome_raw_toggle").performScrollTo().performClick()
        onNodeWithText("{oops").assertIsDisplayed()
        onNodeWithTag("debate_outcome_redraft").performScrollTo().performClick()
        assertEquals(listOf("redraft", "redraft"), fake.calls)
    }

    /** Estado 4 en la lista: la pastilla «Result ready». */
    @Test fun listShowsResultReady() = runComposeUiTest {
        setContent { PotionTheme(dark = false) { DebateItem(debate(DebateOutcomeStatus.Proposed), personas, "now") {} } }
        onNodeWithTag("debate_result_ready_d1", useUnmergedTree = true).assertIsDisplayed()
    }
}
