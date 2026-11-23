package dev.potion.desktop

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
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
                shot(evidence, "4-evidencia-texto")
                onNodeWithText("login-flow.mp4").performClick()
                waitText("Play video", 10)
                shot(evidence, "5-evidencia-video")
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
                onAllNodes(hasSetTextAction()).onFirst().performTextInput("Visor de evidencia en el móvil")
                shotDialog(evidence, "6-nueva-tarjeta")
                onNodeWithText("Create").performClick()
                waitUntil(timeoutMillis = 10_000) { graph.board.cards.value.any { it.title == "Visor de evidencia en el móvil" && it.status == CardStatus.Backlog } }
                waitText("Visor de evidencia en el móvil", 10)
                onNodeWithContentDescription("Close card").performClick()
                shot(evidence, "7-tablero-final")

                // Móvil: el tablero en carrusel y el detalle a pantalla completa.
                phone = true
                waitForIdle()
                shot(evidence, "8-movil-tablero")
                onNodeWithText("Review").performScrollTo()
                onNodeWithText("Drawer de personas").performClick()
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
