package dev.potion.desktop

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.runComposeUiTest
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.GateRun
import dev.potion.shared.protocol.GateStage
import dev.potion.shared.protocol.GateStatus
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.board.BoardQuery
import dev.potion.ui.board.BoardScreen
import dev.potion.ui.board.GateRunCard
import dev.potion.ui.board.gateDuration
import dev.potion.ui.board.gateSummary
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionTheme
import dev.potion.ui.board.GateHistory
import dev.potion.ui.board.gateChanges
import dev.potion.ui.panel.GateLog
import dev.potion.ui.panel.TerminalView
import dev.potion.shared.transcript.Transcript
import androidx.compose.ui.test.onNodeWithTag
import kotlin.test.Test
import kotlin.test.assertEquals

/** Los gates deterministas (0024) se ven en la tarjeta y en el detalle, aparte de la revisión del agente. */
@OptIn(ExperimentalTestApi::class)
class GateRunViewTest {
    // Tal cual lo manda el hub (hub/src/protocol/board.ts).
    private val card = ProtocolJson.decodeFromString<Card>(
        """
        {"id":"c1","projectDir":"/p","title":"Login","body":"","status":"in_progress","assignees":["kai"],
         "evidence":[],"verdicts":[],"comments":[],"createdAt":1,"updatedAt":2,
         "gateRun":{"status":"failed","startedAt":10,"finishedAt":20,"fingerprint":"abc","steps":[
           {"name":"typecheck","status":"passed","durationMs":1400},
           {"name":"hub tests","status":"failed","durationMs":125000,"output":"expected 2, got 3"},
           {"name":"app tests","status":"pending"}]}}
        """.trimIndent(),
    )
    private val personas = listOf(PersonaSummary("kai", "Kai", "worker", "sonnet", "teal", "cloud"))

    @Test fun elJsonDelHubTraeElGateRun() {
        val run = card.gateRun!!
        assertEquals(GateStatus.Failed, run.status)
        assertEquals(listOf(GateStatus.Passed, GateStatus.Failed, GateStatus.Pending), run.steps.map { it.status })
        assertEquals("1.4s", gateDuration(1400))
        assertEquals("2m 05s", gateDuration(125_000))
    }

    @Test fun unaPasadaDeFinDeTurnoYLosFallosSeguidosSeVen() {
        val turn = ProtocolJson.decodeFromString<Card>(
            """
            {"id":"c2","projectDir":"/p","title":"Login","body":"","status":"in_progress","assignees":[],
             "evidence":[],"verdicts":[],"comments":[],"createdAt":1,"updatedAt":2,"gateFailures":3,
             "gateRun":{"status":"failed","stage":"turn","startedAt":10,"steps":[{"name":"hub tests","status":"failed"}]}}
            """.trimIndent(),
        )
        assertEquals(GateStage.Turn, turn.gateRun!!.stage)
        assertEquals(3, turn.gateFailures)
        assertEquals("Turn · ✕ hub tests · 3× in a row", gateSummary(turn.gateRun!!, turn.gateFailures))
        assertEquals("✕ hub tests", gateSummary(card.gateRun!!, 1))
    }

    @Test fun laTarjetaDiceQueGateFallo() = runComposeUiTest {
        setContent {
            PotionTheme(dark = true) {
                BoardScreen(listOf(card), personas, BoardQuery(), {}, null, {}, null, {}, {}, { _, _ -> }, null, wide = true)
            }
        }
        onNodeWithText("✕ hub tests").assertIsDisplayed()
    }

    @Test fun elDetalleListaLosGatesYAbreLaSalidaDelQueFallo() = runComposeUiTest {
        setContent {
            PotionTheme(dark = true) {
                Surface(Modifier.fillMaxSize(), color = Potion.colors.bg) { GateRunCard(card.gateRun!!) }
            }
        }
        onNodeWithText("GATES · DETERMINISTIC").assertIsDisplayed()
        onNodeWithText("typecheck").assertIsDisplayed()
        onNodeWithText("2m 05s").assertIsDisplayed()
        onNodeWithText("expected 2, got 3").assertIsDisplayed() // el que falló, abierto de entrada
        onNodeWithText("hub tests").performClick()
        onNodeWithText("expected 2, got 3").assertDoesNotExist()
    }

    @Test fun cadaGateSePuedeVolverACorrerYElQueFalloAbreSuSalidaEnLaTerminal() = runComposeUiTest {
        val reran = mutableListOf<String>()
        var opened: String? = null
        setContent {
            PotionTheme(dark = true) {
                Surface(Modifier.fillMaxSize(), color = Potion.colors.bg) {
                    GateRunCard(card.gateRun!!, onRerun = { reran += it }, onOpenLog = { opened = it.name })
                }
            }
        }
        onNodeWithContentDescription("Re-run typecheck").performClick()
        onNodeWithContentDescription("Open hub tests output in terminal").performClick()
        onNodeWithContentDescription("Open typecheck output in terminal").assertDoesNotExist() // pasó: no hay salida
        assertEquals(listOf("typecheck"), reran)
        assertEquals("hub tests", opened)
    }

    @Test fun laTerminalMuestraArribaLaSalidaDelGate() = runComposeUiTest {
        setContent {
            PotionTheme(dark = true) {
                TerminalView(Transcript.Empty, GateLog("Login · hub tests", "expected 2, got 3"))
            }
        }
        onNodeWithTag("gate_log").assertIsDisplayed()
        onNodeWithText("gate · Login · hub tests").assertIsDisplayed()
        onNodeWithText("expected 2, got 3").assertIsDisplayed()
    }

    @Test fun elHistorialDiceQueCambioEntrePasadas() = runComposeUiTest {
        val red = card.gateRun!!
        val fixed = red.copy(startedAt = 30, steps = red.steps.map { it.copy(status = GateStatus.Passed) }, status = GateStatus.Passed)
        val broke = fixed.copy(startedAt = 50, only = "typecheck", steps = listOf(red.steps[0].copy(status = GateStatus.Failed)), status = GateStatus.Failed)
        assertEquals(listOf("hub tests ✕→✓"), gateChanges(red, fixed)) // "app tests" estaba pendiente: no cuenta
        assertEquals(listOf("typecheck ✓→✕"), gateChanges(fixed, broke))
        setContent {
            PotionTheme(dark = true) { GateHistory(listOf(red, fixed, broke), current = broke, now = 60_000) }
        }
        onNodeWithText("Previous runs (2)").performClick()
        onNodeWithText("hub tests ✕→✓").assertIsDisplayed()
    }
}
