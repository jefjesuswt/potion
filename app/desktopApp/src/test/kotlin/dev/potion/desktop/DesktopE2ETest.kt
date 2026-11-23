package dev.potion.desktop

import androidx.compose.ui.graphics.toAwtImage
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.runComposeUiTest
import dev.potion.shared.EndpointStore
import dev.potion.shared.PotionGraph
import dev.potion.shared.client.HubEndpoint
import dev.potion.shared.client.InMemorySeqStore
import dev.potion.ui.app.PotionApp
import java.io.File
import javax.imageio.ImageIO
import kotlin.test.Test
import kotlin.time.Duration.Companion.minutes

/**
 * Criterio de "hecho" de la fase 1c (SPEC §19), con la UI real y un hub real:
 * abrir una sesión nueva, aprobar un Bash con el botón, hacer steer e interrupt.
 * Solo corre con POTION_E2E_HOME (lo prepara app/scripts/e2e-desktop.sh): usa Claude de verdad.
 */
@OptIn(ExperimentalTestApi::class)
class DesktopE2ETest {
    private val home = System.getenv("POTION_E2E_HOME")
    private val project = System.getenv("POTION_E2E_PROJECT")
    private val evidence = File(System.getenv("POTION_E2E_EVIDENCE") ?: "build/e2e").apply { mkdirs() }

    @Test fun abrirSesionAprobarBashSteerEInterrupt() {
        if (home == null || project == null) return println("POTION_E2E_HOME sin definir: se salta la prueba de punta a punta.")
        val endpoint = LocalHub.discover(mapOf("POTION_HOME" to home)) ?: error("no hay token en $home")
        val graph = PotionGraph(MemoryEndpoints(endpoint), InMemorySeqStore())
        try {
            runComposeUiTest(testTimeout = 10.minutes) {
                setContent { PotionApp(graph) }
                waitText("Kai", 20)
                shot("1-inicio")

                // 1. Tocar a Kai (sin sesiones) abre un chat nuevo; el entorno se elige con el explorador de carpetas.
                onNodeWithText("Kai").performClick()
                waitText("What are we working on?", 10)
                onNodeWithText("No environment · just chat").performClick()
                onNodeWithText("Browse folders…").performClick()
                waitText("Use this folder", 10)
                onNodeWithTag("crumb:/").performClick() // raíz de la ruta
                waitUntil(timeoutMillis = 10_000) { onAllNodesWithTag("crumb:/").fetchSemanticsNodes().size == 1 && onAllNodesWithTag("crumb:/home").fetchSemanticsNodes().isEmpty() }
                var at = ""
                for (part in File(project).absolutePath.trim('/').split('/')) { at += "/$part"; openFolder(part, at) }
                shotDialog("2-explorador")
                onNodeWithText("Use this folder").performClick()
                waitText(File(project).name, 10)
                shot("3-chat-nuevo")
                send("Ejecuta con la herramienta Bash exactamente: touch potion-e2e-ok.txt && ls. Luego responde solo con lo que listó.")

                // 2. Llega la tarjeta de permiso y se aprueba con el botón.
                waitText("Allow", 120)
                shot("4-permiso")
                approveUntilTurnEnds()
                waitUntil(timeoutMillis = 5_000) { onAllNodesWithText("potion-e2e-ok", substring = true).fetchSemanticsNodes().size >= 2 }
                shot("5-bash-aprobado")

                // Panel derecho: la terminal muestra el Bash, "Changes" el archivo nuevo y el entorno la rama.
                onNodeWithContentDescription("Terminal").performClick()
                waitText("$ touch potion-e2e-ok.txt", 10)
                onNodeWithContentDescription("Changes").performClick()
                waitText("potion-e2e-ok.txt", 20)
                waitText("Branch · main", 10)
                shot("5b-panel-cambios")
                onNodeWithContentDescription("Environment").performClick()
                waitText("Background tasks", 10)
                onNodeWithContentDescription("Agent screen").performClick()
                waitText("Last:", 10)
                shot("5c-panel-agente")
                onNodeWithContentDescription("Close panel").performClick()

                // 3. Steer: con el agente trabajando, un mensaje nuevo cambia el rumbo del turno en curso.
                send("Escribe un poema de 40 versos sobre pociones, verso a verso.")
                waitDescription("Stop", 60)
                send("Cambio de planes: deja el poema y responde solo con la palabra RUMBO-NUEVO.")
                waitUntil(timeoutMillis = 120_000) { onAllNodesWithText("RUMBO-NUEVO").fetchSemanticsNodes().isNotEmpty() }
                waitIdleSession()
                shot("6-steer")

                // 4. Interrupt: detener a mitad de turno.
                send("Cuenta del 1 al 300 en palabras, un número por línea, sin usar herramientas.")
                waitDescription("Stop", 60)
                waitUntil(timeoutMillis = 60_000) { onAllNodesWithText("uno\ndos", substring = true, ignoreCase = true).fetchSemanticsNodes().isNotEmpty() }
                onNodeWithContentDescription("Stop").performClick()
                waitText("Interrupted", 60)
                shot("7-interrumpido")

                // 5. Ajustes en vivo desde el pie: modo Plan y otro modelo; la sesión sigue respondiendo.
                onNodeWithContentDescription("Permission mode").performClick()
                onAllNodesWithText("Plan", substring = true).onFirst().performClick()
                waitUntil(timeoutMillis = 10_000) { onAllNodesWithText("Plan").fetchSemanticsNodes().isNotEmpty() }
                onNodeWithContentDescription("Model and effort").performClick()
                onAllNodesWithText("Sonnet", substring = true).onFirst().performClick()
                waitUntil(timeoutMillis = 10_000) { onAllNodesWithText("Sonnet", substring = true).fetchSemanticsNodes().isNotEmpty() }
                send("Responde solo con la palabra AJUSTES-OK.")
                waitUntil(timeoutMillis = 120_000) { onAllNodesWithText("AJUSTES-OK").fetchSemanticsNodes().isNotEmpty() }
                waitIdleSession()
                shot("8-ajustes")
            }
        } finally {
            graph.close()
        }
    }

    private fun ComposeUiTest.send(text: String) {
        onNodeWithTag("composer").performTextInput(text)
        onNodeWithContentDescription("Send", substring = true).performClick()
    }

    /** Entra en una carpeta del explorador (la lista es perezosa: primero se desplaza hasta ella). */
    private fun ComposeUiTest.openFolder(name: String, path: String) {
        waitUntil(timeoutMillis = 10_000) { onAllNodesWithTag("folder-list").fetchSemanticsNodes().isNotEmpty() }
        onNodeWithTag("folder-list").performScrollToNode(hasText(name))
        onAllNodesWithText(name).onLast().performClick()
        // Entró cuando la ruta de arriba ya llega a la carpeta (el listado nuevo es asíncrono).
        waitUntil(timeoutMillis = 10_000) { onAllNodesWithTag("crumb:$path").fetchSemanticsNodes().isNotEmpty() }
    }

    /**
     * Aprueba cada tarjeta de permiso que llegue hasta que el turno termine: el agente a veces
     * decide comprobar algo con un segundo comando, y eso no debe romper la prueba.
     */
    private fun ComposeUiTest.approveUntilTurnEnds(timeoutMs: Long = 180_000) {
        waitUntil(timeoutMillis = timeoutMs) {
            onAllNodesWithText("Allow").fetchSemanticsNodes().firstOrNull()?.let { onAllNodesWithText("Allow")[0].performClick() }
            onAllNodesWithText("Turn finished", substring = true).fetchSemanticsNodes().isNotEmpty()
        }
    }

    private fun ComposeUiTest.waitText(text: String, seconds: Long) =
        waitUntil(timeoutMillis = seconds * 1000) { onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty() }

    private fun ComposeUiTest.waitDescription(desc: String, seconds: Long) =
        waitUntil(timeoutMillis = seconds * 1000) { onAllNodesWithContentDescription(desc).fetchSemanticsNodes().isNotEmpty() }

    /** El turno terminó cuando el botón de detener desaparece. */
    private fun ComposeUiTest.waitIdleSession() =
        waitUntil(timeoutMillis = 120_000) { onAllNodesWithContentDescription("Stop").fetchSemanticsNodes().isEmpty() }

    private fun ComposeUiTest.shot(name: String) {
        val f = File(evidence, "$name.png")
        // La primera raíz es la ventana; las demás, popups (tooltips, menús).
        ImageIO.write(onAllNodes(isRoot())[0].captureToImage().toAwtImage(), "png", f)
        println("evidencia: ${f.absolutePath}")
    }

    /** Los diálogos son otra raíz: se capturan aparte. */
    private fun ComposeUiTest.shotDialog(name: String) {
        val f = File(evidence, "$name.png")
        ImageIO.write(onNode(isDialog()).captureToImage().toAwtImage(), "png", f)
    }

    private class MemoryEndpoints(private var ep: HubEndpoint?) : EndpointStore {
        override fun load() = ep
        override fun save(endpoint: HubEndpoint) { ep = endpoint }
        override fun clear() { ep = null }
    }
}
