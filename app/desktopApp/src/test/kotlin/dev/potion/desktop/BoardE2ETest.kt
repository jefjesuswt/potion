package dev.potion.desktop

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performMouseInput
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.PotionGraph
import dev.potion.shared.client.InMemorySeqStore
import dev.potion.shared.protocol.CardStatus
import dev.potion.ui.app.PotionApp
import kotlinx.coroutines.runBlocking
import java.io.File
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Duration.Companion.minutes

/**
 * Tablero y evidencia con la UI real contra un hub real (sin Claude: no gasta cuota).
 * Solo corre con POTION_E2E_HOME; lo prepara app/scripts/e2e-board.sh, que siembra el tablero.
 */
@OptIn(ExperimentalTestApi::class)
class BoardE2ETest {
    private val home = System.getenv("POTION_E2E_HOME")
    private val evidence = File(System.getenv("POTION_E2E_EVIDENCE") ?: "build/e2e-board").apply { mkdirs() }

    @Test fun tableroGuardrailEvidenciaYMovil() {
        if (home == null) return println("POTION_E2E_HOME sin definir: se salta la prueba del tablero.")
        val endpoint = LocalHub.discover(mapOf("POTION_HOME" to home)) ?: error("no hay token en $home")
        val graph = PotionGraph(MemoryEndpoints(endpoint), InMemorySeqStore())
        try {
            runComposeUiTest(testTimeout = 5.minutes) {
                var phone by mutableStateOf(false)
                setContent {
                    Box(if (phone) Modifier.size(400.dp, 780.dp) else Modifier.fillMaxSize()) { PotionApp(graph) }
                }
                waitText("Board", 20)
                onNodeWithText("Board").performClick()
                waitText("Drawer de personas", 20)
                shot(evidence, "1-tablero")

                // Arrastrar: Ready → In progress. Soltar pide el movimiento al hub.
                val tile = onNodeWithText("Pantalla de ajustes")
                val from = tile.fetchSemanticsNode().boundsInRoot.center
                val to = onNodeWithText("In progress").fetchSemanticsNode().boundsInRoot.center + Offset(0f, 40f)
                tile.performMouseInput {
                    moveTo(center)
                    press()
                    repeat(10) { i -> moveTo(center + (to - from) * ((i + 1) / 10f)) }
                }
                shot(evidence, "1b-arrastrando")
                tile.performMouseInput { release() }
                waitUntil(timeoutMillis = 10_000) { graph.board.cards.value.any { it.title == "Pantalla de ajustes" && it.status == CardStatus.InProgress } }

                // El guardrail del hub: sin un PASS ajeno, Revisión → Verificado se rechaza y se explica.
                onNodeWithText("Review").performScrollTo()
                onNodeWithText("Drawer de personas").performClick()
                waitText("Verdict history", 10)
                onNodeWithText("Move to…").performClick()
                onAllNodesWithText("Verified").onLast().performClick() // el menú es otra raíz, después de la ventana
                waitText("needs_pass", 10)
                shot(evidence, "2-guardrail-needs_pass")

                // Visor: la captura (PNG servido por el enlace firmado) y el log de decisiones como texto.
                onNodeWithText("login-after.png").performClick()
                waitDescription("login-after.png", 20)
                shot(evidence, "3-evidencia-imagen")
                onNodeWithText("decisions.tsv").performClick()
                waitText("Dividir la fase 2", 20)
                shot(evidence, "4-evidencia-tabla")
                onNodeWithText("login-flow.mp4").performClick()
                waitText("Play video", 10)
                shot(evidence, "5-evidencia-video")

                // Tu veredicto, sobre el archivo que miras: un PASS tuyo cuenta como ajeno y la tarjeta pasa a Verified.
                onAllNodesWithText("login-after.png").onFirst().performClick()
                onNodeWithText("PASS").performClick()
                waitText("Why? (based on login-after.png)", 10)
                onAllNodes(hasSetTextAction()).onLast().performTextInput("La insignia se distingue en oscuro")
                shotDialog(evidence, "5b-veredicto")
                onNodeWithText("Submit PASS").performClick()
                waitUntil(timeoutMillis = 10_000) { graph.board.cards.value.any { it.title == "Drawer de personas" && it.status == CardStatus.Verified } }
                waitText("La insignia se distingue en oscuro", 10)
                shot(evidence, "5c-veredicto-pass")
                onNodeWithContentDescription("Back to the card").performClick()
                onNodeWithContentDescription("Close card").performClick()

                // Hecho solo lo confirmas tú: Verificado → Hecho desde la app.
                onNodeWithText("Verified").performScrollTo()
                onNodeWithText("ViewModel del login").performClick()
                onNodeWithText("Move to…").performClick()
                onAllNodesWithText("Done").onLast().performClick()
                waitUntil(timeoutMillis = 10_000) { graph.board.cards.value.any { it.title == "ViewModel del login" && it.status == CardStatus.Done } }
                onNodeWithContentDescription("Close card").performClick()

                // Nueva tarjeta: nace en Backlog.
                onNodeWithText("New card").performClick()
                waitText("What has to be done", 10)
                onAllNodes(hasSetTextAction() and hasAnyAncestor(isDialog())).onFirst().performTextInput("Visor de evidencia en el móvil")
                shotDialog(evidence, "6-nueva-tarjeta")
                onNodeWithText("Create").performClick()
                waitUntil(timeoutMillis = 10_000) { graph.board.cards.value.any { it.title == "Visor de evidencia en el móvil" && it.status == CardStatus.Backlog } }
                waitText("Visor de evidencia en el móvil", 10)
                onNodeWithContentDescription("Close card").performClick()
                shot(evidence, "7-tablero-final")

                // El pie del sidebar como en el prototipo: permisos, evals, skills y MCP, ajustes; y la búsqueda.
                onNodeWithText("Permissions").performClick()
                waitText("Nothing is waiting for your approval.", 10)
                shot(evidence, "7b-permisos")
                // Evals, Skills & MCP y Settings abren el panel de ajustes, como el de Claude.
                onNodeWithText("Evals").performClick()
                waitText("Blind soul evals", 10)
                onAllNodes(hasText("Skills & MCP") and hasAnyAncestor(isDialog())).onFirst().performClick()
                waitText("MCP servers", 10)
                shotDialog(evidence, "7c-skills-mcp")
                onAllNodes(hasText("Personas") and hasAnyAncestor(isDialog())).onFirst().performClick()
                waitText("Permission mode", 10)
                shotDialog(evidence, "7d-ajustes-personas")
                onNodeWithContentDescription("Close settings").performClick()
                onNodeWithText("Settings").performClick()
                waitText("Theme", 10)
                shotDialog(evidence, "7d-ajustes")
                onNodeWithContentDescription("Close settings").performClick()
                onNode(hasSetTextAction()).performTextInput("verif")
                waitUntil(timeoutMillis = 5_000) { onAllNodesWithText("Kai").fetchSemanticsNodes().none { it.boundsInRoot.left < 300f } }
                shot(evidence, "7e-busqueda")
                onNodeWithContentDescription("Clear search").performClick()
                onAllNodesWithText("Board").onFirst().performClick()

                // Móvil: una columna por fila y el detalle a pantalla completa.
                phone = true
                waitForIdle()
                shot(evidence, "8-movil-tablero")
                onNodeWithText("Drawer de personas").performScrollTo().performClick()
                waitText("Verdict history", 10)
                shot(evidence, "9-movil-detalle")
            }

            // El video va al reproductor del sistema con el enlace firmado: comprobamos que lo sirve con Range.
            val card = graph.board.cards.value.first { it.title == "Drawer de personas" }
            val video = card.evidence.first { it.fileName == "login-flow.mp4" }
            val url = runBlocking { graph.evidence.url(card.id, video.id) }
            val res = HttpClient.newHttpClient().send(
                HttpRequest.newBuilder(URI(url)).header("Range", "bytes=0-1023").build(), HttpResponse.BodyHandlers.ofByteArray(),
            )
            assertEquals(206, res.statusCode())
            assertEquals(1024, res.body().size)
            assertEquals("video/mp4", res.headers().firstValue("content-type").orElse(""))
        } finally {
            graph.close()
        }
    }
}
