package dev.potion.ui.panel

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.potion.shared.data.TerminalRepository
import dev.potion.ui.terminal.ShellTerminal

/**
 * Terminal: una shell de verdad del equipo del hub (docs/decisions/0032). Arriba, la salida de un gate si se
 * abrió una desde el chat. Los comandos del agente siguen en "Agent" (últimos) y en el chat.
 */
@Composable
fun TerminalView(terminal: TerminalRepository, compact: Boolean, gateLog: GateLog? = null, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        gateLog?.let { log ->
            TerminalBox(Modifier.heightIn(max = 220.dp).verticalScroll(rememberScrollState()).testTag("gate_log")) {
                TerminalLine("gate · ${log.title}", TerminalLineKind.Command)
                log.output.trimEnd().lines().forEach { TerminalLine(it, TerminalLineKind.Error) }
            }
        }
        ShellTerminal(terminal, extraKeys = compact, modifier = Modifier.weight(1f))
    }
}
