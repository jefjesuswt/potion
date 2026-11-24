package dev.potion.desktop

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.runComposeUiTest
import dev.potion.shared.protocol.Actor
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.HealthCheckId
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.shared.protocol.RepoHealth
import dev.potion.shared.protocol.Verdict
import dev.potion.shared.protocol.VerdictValue
import dev.potion.ui.board.CardDetail
import dev.potion.ui.board.NewCard
import dev.potion.ui.board.hardenRepoCard
import dev.potion.ui.board.ruleCard
import dev.potion.ui.panel.RepoHealthSection
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** "Harden repo" y "Turn into rule": del chequeo de salud y de un fallo a una tarjeta que lo arregla (capas 2 y 3). */
@OptIn(ExperimentalTestApi::class)
class HarnessCardsTest {
    // Tal cual lo manda el hub (fs.health).
    private val health = ProtocolJson.decodeFromString<RepoHealth>(
        """
        {"dir":"/p","stack":["gradle","node"],"checks":[
          {"id":"harness","label":"Gates harness","ok":true,"detail":".potion/harness.json"},
          {"id":"lint","label":"Linter or formatter","ok":false,"detail":"No linter config found."},
          {"id":"tests","label":"Tests","ok":true,"detail":"hub/test"},
          {"id":"featureMap","label":"Feature maps","ok":true,"detail":"docs/features"},
          {"id":"ci","label":"CI","ok":false,"detail":"No .github/workflows: nothing runs on push."}]}
        """.trimIndent(),
    )
    private val card = Card("c1234567", "/p", "Login", "", status = CardStatus.InProgress, assignees = emptyList(), evidence = emptyList(), verdicts = emptyList(), comments = emptyList(), createdAt = 1, updatedAt = 2)

    @Test fun hardenRepoEncargaSoloLoQueFalta() {
        assertEquals(HealthCheckId.FeatureMap, health.checks[3].id)
        val c = assertNotNull(hardenRepoCard(health))
        assertEquals("/p", c.projectDir)
        assertEquals("Harden repo: linter or formatter, ci", c.title)
        assertTrue("Stack: gradle, node" in c.body)
        assertTrue("ktlint/detekt" in c.body && ".github/workflows/ci.yml" in c.body)
        assertTrue("Write `.potion/harness.json`" !in c.body) // el harness ya está
        assertNull(hardenRepoCard(health.copy(checks = health.checks.map { it.copy(ok = true) })))
    }

    @Test fun unFalloSeConvierteEnUnaReglaDeCapa3() {
        val c = ruleCard(card, "Imported app/ui from app/shared\nagain")
        assertEquals("/p", c.projectDir)
        assertEquals("Rule: Imported app/ui from app/shared", c.title)
        assertTrue("> Imported app/ui from app/shared\n> again" in c.body)
        assertTrue("c1234567" in c.body && "harness_run" in c.body)
    }

    @Test fun laSaludDelRepoSeVeYHardenCreaLaTarjeta() = runComposeUiTest {
        var created: NewCard? = null
        setContent { PotionTheme(dark = true) { RepoHealthSection("/p", { health }) { created = it } } }
        waitUntil(timeoutMillis = 2_000) { onAllNodes(androidx.compose.ui.test.hasText("Harden repo")).fetchSemanticsNodes().isNotEmpty() }
        onNodeWithText("3/5").assertIsDisplayed()
        onNodeWithText("No linter config found.").assertIsDisplayed()
        onNodeWithText("Harden repo").performClick()
        assertEquals("Harden repo: linter or formatter, ci", created?.title)
    }

    @Test fun turnIntoRuleEnUnFailLlevaSuMotivo() = runComposeUiTest {
        var rule: String? = null
        val failed = card.copy(verdicts = listOf(Verdict("v1", VerdictValue.FAIL, "Menu cut off at the bottom", emptyList(), Actor.Human, 3)))
        setContent {
            PotionTheme(dark = true) {
                CardDetail(
                    failed, emptyList<PersonaSummary>(), onClose = {}, onMove = {}, onComment = { _, _ -> }, searchFiles = { emptyList() },
                    onOpenEvidence = {}, onReview = {}, onMakeRule = { rule = it },
                )
            }
        }
        onNodeWithText("Turn into rule").performClick()
        assertEquals("Menu cut off at the bottom", rule)
    }
}
