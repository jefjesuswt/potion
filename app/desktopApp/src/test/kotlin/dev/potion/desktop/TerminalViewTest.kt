package dev.potion.desktop

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toAwtImage
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.client.HubApi
import dev.potion.shared.data.SessionRepository
import dev.potion.shared.data.TaskRepository
import dev.potion.shared.data.TerminalRepository
import dev.potion.shared.protocol.BackgroundTask
import dev.potion.shared.protocol.Empty
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.Request
import dev.potion.shared.protocol.TaskOutput
import dev.potion.shared.protocol.TaskStatus
import dev.potion.shared.protocol.TerminalInfo
import dev.potion.shared.protocol.TerminalInputPayload
import dev.potion.ui.panel.GateLog
import dev.potion.ui.panel.TerminalView
import dev.potion.ui.terminal.BackgroundTasksSection
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import java.io.File
import javax.imageio.ImageIO
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Un prompt como el de starship/powerlevel: colores 16/256/truecolor y glifos Nerd Font. */
private const val PROMPT =
    "\u001B[38;2;137;180;250m \u001B[1;34m~/potion\u001B[0m on \u001B[35m main\u001B[0m \u001B[38;5;208m 3\u001B[0m\r\n" +
        "\u001B[41m  red  \u001B[42m green \u001B[44m blue \u001B[0m \u001B[33m src\u001B[0m \u001B[36m node\u001B[0m \u001B[31m rust\u001B[0m\r\n" +
        "\u001B[32m❯\u001B[0m "

/** Hub de mentira: responde lo justo y apunta lo que la app teclea. */
private class ScriptedHub : HubApi {
    override val connection = MutableStateFlow<ConnectionState>(ConnectionState.Connected("test"))
    override val messages = MutableSharedFlow<HubMessage>(extraBufferCapacity = 64)
    val typed = mutableListOf<String>()
    var tasks = listOf<BackgroundTask>()

    @Suppress("UNCHECKED_CAST")
    override suspend fun <P, R> call(request: Request<P, R>, payload: P): R = when (request.type) {
        "terminal.open" -> TerminalInfo("t1", "/usr/bin/zsh", PROMPT)
        "terminal.input" -> Empty.also { typed += (payload as TerminalInputPayload).data }
        "tasks.list" -> tasks
        "sessions.list" -> emptyList<Any>()
        "task.output" -> TaskOutput("\u001B[32m✓\u001B[0m compiled 312 modules\r\nlistening on \u001B[1mhttp://localhost:3000\u001B[0m\r\n", false)
        else -> Empty
    } as R
}

@OptIn(ExperimentalTestApi::class)
class TerminalViewTest {
    private val evidence = File("build/evidence/terminal").apply { mkdirs() }

    @Test fun laTerminalPintaColoresYGlifosYLaBarraMandaTeclas() = runComposeUiTest {
        val hub = ScriptedHub()
        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(420.dp, 560.dp).background(Potion.colors.bg).padding(8.dp)) {
                    TerminalView(TerminalRepository(hub), compact = true, gateLog = GateLog("Login · hub tests", "expected 2, got 3"))
                }
            }
        }
        waitForIdle()
        onNodeWithTag("gate_log").assertIsDisplayed()
        onNodeWithText("gate · Login · hub tests").assertIsDisplayed()
        onNodeWithTag("terminal_keys").assertIsDisplayed()

        // El fondo rojo de "\e[41m" está pintado: el emulador entendió la secuencia.
        val img = onNodeWithTag("shell_terminal").captureToImage().toAwtImage()
        val reds = (0 until img.width step 2).sumOf { x -> (0 until img.height step 2).count { y -> isRed(img.getRGB(x, y)) } }
        assertTrue(reds > 20, "no se ve el fondo rojo de \\e[41m")
        ImageIO.write(onAllNodesRoot().captureToImage().toAwtImage(), "png", File(evidence, "terminal-movil.png"))

        onNodeWithTag("key_Esc").performClick()
        onNodeWithTag("key_Ctrl").performClick()
        onNodeWithTag("key_Up").performClick()
        onNodeWithTag("key_Tab").performClick()
        waitForIdle()
        assertEquals(listOf("\u001B", "\u001B[1;5A", "\t"), hub.typed.filter { it.isNotEmpty() && !it.startsWith("\u001B[?") && !it.startsWith("\u001B[>") })
    }

    @Test fun lasTareasEnSegundoPlanoSeVenYAbrenSuSalida() = runComposeUiTest {
        val hub = ScriptedHub().apply {
            tasks = listOf(
                BackgroundTask("s1", "b2", "bun run dev", TaskStatus.Running, System.currentTimeMillis() - 4 * 60_000),
                BackgroundTask("s1", "b1", "./gradlew :ui:desktopTest", TaskStatus.Failed, System.currentTimeMillis() - 30 * 60_000, System.currentTimeMillis() - 12 * 60_000),
            )
        }
        val scope = CoroutineScope(Dispatchers.Unconfined)
        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(320.dp, 300.dp).background(Potion.colors.bg)) {
                    BackgroundTasksSection(TaskRepository(hub, scope), SessionRepository(hub, scope))
                }
            }
        }
        waitUntil(timeoutMillis = 5_000) { runCatching { onNodeWithText("bun run dev").assertExists() }.isSuccess }
        onNodeWithText("Background tasks · 1 running").assertIsDisplayed()
        ImageIO.write(onAllNodesRoot().captureToImage().toAwtImage(), "png", File(evidence, "tareas-sidebar.png"))
        onNodeWithTag("task:b2").performClick()
        waitForIdle()
        onNodeWithTag("task_output").assertIsDisplayed()
        onNodeWithText("running").assertIsDisplayed()
        shotDialog(evidence, "tarea-salida")
    }

    private fun androidx.compose.ui.test.ComposeUiTest.onAllNodesRoot() = onAllNodes(isRoot())[0]

    private fun isRed(argb: Int): Boolean {
        val r = argb shr 16 and 0xff
        val g = argb shr 8 and 0xff
        val b = argb and 0xff
        return r > 150 && g < 90 && b < 90
    }
}
