package dev.potion.desktop

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.PotionGraph
import dev.potion.shared.client.InMemorySeqStore
import dev.potion.shared.protocol.HubMessage
import dev.potion.ui.panel.TerminalView
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import java.io.File
import kotlin.test.Test
import kotlin.time.Duration.Companion.minutes

/**
 * La terminal contra un hub real y la shell de verdad del equipo (docs/decisions/0032), sin Claude.
 * Solo corre con POTION_TERMINAL_HOME (el $POTION_HOME de un hub en marcha); deja la captura en la evidencia.
 */
@OptIn(ExperimentalTestApi::class)
class TerminalLiveTest {
    private val home = System.getenv("POTION_TERMINAL_HOME")
    private val evidence = File("build/evidence/terminal").apply { mkdirs() }

    @Test fun laShellRealPintaColoresYGlifos() {
        if (home == null) return println("POTION_TERMINAL_HOME sin definir: se salta la terminal en vivo.")
        val endpoint = LocalHub.discover(mapOf("POTION_HOME" to home)) ?: error("no hay token en $home")
        val graph = PotionGraph(MemoryEndpoints(endpoint), InMemorySeqStore())
        val output = StringBuffer()
        var terminalId: String? = null
        graph.scope.launch(Dispatchers.IO) {
            graph.terminal.events.filterIsInstance<HubMessage.TerminalOutput>().collect { terminalId = it.terminalId; output.append(it.data) }
        }
        try {
            runComposeUiTest(testTimeout = 2.minutes) {
                setContent {
                    PotionTheme(dark = true) {
                        Box(Modifier.size(900.dp, 420.dp).background(Potion.colors.bg).padding(8.dp)) {
                            TerminalView(graph.terminal, compact = false, gateLog = null)
                        }
                    }
                }
                waitUntil(timeoutMillis = 30_000) { terminalId != null }
                Thread.sleep(2_000) // que la shell termine de pintar el prompt
                runBlocking { graph.terminal.input(terminalId!!, COMMAND + "\r") }
                // Sale dos veces: el eco del comando y su salida.
                waitUntil(timeoutMillis = 20_000) { Regex("glyphs-ok").findAll(output).count() >= 2 }
                Thread.sleep(1_000)
                waitForIdle()
                shot(evidence, "terminal-escritorio-real")
            }
        } finally {
            graph.close()
        }
    }

    private companion object {
        // pwsh y bash entienden printf-like con escapes distintos: se usa la sintaxis de cada uno.
        val COMMAND = if (System.getProperty("os.name").startsWith("Windows"))
            "Write-Host \"`e[41m red `e[42m green `e[44m blue `e[0m `e[38;5;208m256`e[0m `e[38;2;180;120;255mtruecolor`e[0m `u{e0a0} main `u{f0e7} `u{f07b} src `u{e718} node `u{e7a8} rust`nglyphs-ok\""
        else
            "printf '\\e[41m red \\e[42m green \\e[44m blue \\e[0m \\e[38;5;208m256\\e[0m \\e[38;2;180;120;255mtruecolor\\e[0m \\ue0a0 main \\uf0e7 \\uf07b src \\ue718 node \\ue7a8 rust\\nglyphs-ok\\n'"
    }
}
