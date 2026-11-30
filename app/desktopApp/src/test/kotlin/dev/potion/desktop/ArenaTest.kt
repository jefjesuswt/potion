package dev.potion.desktop

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.runComposeUiTest
import dev.potion.shared.protocol.Arena
import dev.potion.shared.protocol.ArenaAttempt
import dev.potion.shared.protocol.ArenaStatus
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.GateRun
import dev.potion.shared.protocol.GateStatus
import dev.potion.shared.protocol.GateStep
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.ui.board.ArenaButton
import dev.potion.ui.board.ArenaSection
import dev.potion.ui.board.arenaLine
import dev.potion.ui.board.attemptFacts
import dev.potion.ui.board.canStartArena
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** Arena best-of-N (0031): elegir personas, ver los intentos y quedarse con uno. */
@OptIn(ExperimentalTestApi::class)
class ArenaTest {
    private val personas = listOf(
        PersonaSummary("nova", "Nova", "worker", "sonnet", "red"),
        PersonaSummary("kai", "Kai", "worker", "sonnet", "teal"),
        PersonaSummary("ada", "Ada", "coordinador", "opus", "purple"),
    )
    private fun gates(s: GateStatus) = GateRun(s, steps = listOf(GateStep("tests", s)), startedAt = 1)
    private val arena = Arena(
        ArenaStatus.Decided, "rex",
        listOf(
            ArenaAttempt("a1", "nova", "s1", "/wt/a1", "potion/a1", "done", gates(GateStatus.Failed), 10, 2, 4.0, "Rompe los tests"),
            ArenaAttempt("a2", "kai", "s2", "/wt/a2", "potion/a2", "done", gates(GateStatus.Passed), 6, 1, 9.0, "Pequeño y verde"),
        ),
        winnerId = "a2",
    )

    @Test fun losIntentosSeVenYPromoteMandaElSuyo() = runComposeUiTest {
        var kept: String? = null
        setContent { PotionTheme(dark = true) { ArenaSection(arena, personas, { kept = it.id }, {}, {}) } }
        onNodeWithText("Arena · judge picks Kai").assertIsDisplayed()
        onNodeWithText("Pequeño y verde").assertIsDisplayed()
        onNodeWithText("9/10").assertIsDisplayed()
        onNodeWithTag("promote_a2").performClick()
        assertEquals("a2", kept)
    }

    @Test fun elDialogoArrancaConDosOTresPersonasYSinElCoordinador() = runComposeUiTest {
        var started: List<String>? = null
        setContent { PotionTheme(dark = true) { ArenaButton(personas) { started = it } } }
        onNodeWithTag("arena_start").performClick()
        onNodeWithText("Ada").assertDoesNotExist()
        onNodeWithText("Nova").performClick()
        onNodeWithTag("arena_go").assertIsNotEnabled()
        onNodeWithText("Kai").performClick()
        onNodeWithTag("arena_go").assertIsEnabled().performClick()
        assertEquals(listOf("nova", "kai"), started)
    }

    @Test fun lineasYReglas() {
        assertEquals("✕ tests · +10 −2", attemptFacts(arena.attempts[0]))
        assertEquals("Working…", attemptFacts(arena.attempts[0].copy(status = "working")))
        assertEquals("tie: your call", arenaLine(arena.copy(winnerId = null), personas))
        // 0044: si solo un intento pasa los gates gana sin juez (sin nota); si ninguno, no hay nada que juzgar.
        val noScore = arena.copy(attempts = arena.attempts.map { it.copy(score = null) })
        assertEquals("only Kai passed the gates", arenaLine(noScore, personas))
        val allRed = noScore.copy(winnerId = null, attempts = noScore.attempts.map { it.copy(gateRun = gates(GateStatus.Failed)) })
        assertEquals("no attempt passed the gates", arenaLine(allRed, personas))
        assertEquals("1/2 done", arenaLine(arena.copy(status = ArenaStatus.Running, attempts = listOf(arena.attempts[0], arena.attempts[1].copy(status = "working"))), personas))
        val card = ProtocolJson.decodeFromString(Card.serializer(), """{"id":"c","projectDir":"/p","title":"t","body":"","status":"ready","assignees":[],"evidence":[],"verdicts":[],"comments":[],"createdAt":1,"updatedAt":1}""")
        assertTrue(canStartArena(card))
        assertFalse(canStartArena(card.copy(arena = arena)))
        assertFalse(canStartArena(card.copy(status = CardStatus.InProgress)))
        assertTrue(canStartArena(card.copy(arena = arena.copy(status = ArenaStatus.Discarded))))
    }
}
