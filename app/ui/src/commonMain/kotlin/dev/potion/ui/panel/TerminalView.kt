package dev.potion.ui.panel

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.potion.shared.transcript.Transcript

/** Terminal: los comandos Bash de la sesión con su salida, siguiendo al último. Arriba, la salida de un gate si se abrió una. */
@Composable
fun TerminalView(transcript: Transcript, gateLog: GateLog? = null, modifier: Modifier = Modifier) {
    val entries = terminalEntries(transcript)
    val list = rememberLazyListState()
    LaunchedEffect(gateLog, entries.size, entries.lastOrNull()?.output) {
        if (gateLog != null) list.scrollToItem(0) else if (entries.isNotEmpty()) list.animateScrollToItem(entries.lastIndex)
    }
    if (entries.isEmpty() && gateLog == null) return PanelEmpty("No commands in this session yet.")
    LazyColumn(modifier.fillMaxSize(), state = list, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        gateLog?.let { log ->
            item(key = "gate") {
                TerminalBox(Modifier.testTag("gate_log")) {
                    TerminalLine("gate · ${log.title}", TerminalLineKind.Command)
                    log.output.trimEnd().lines().forEach { TerminalLine(it, TerminalLineKind.Error) }
                }
            }
        }
        items(entries, key = { it.key }) { e -> TerminalBox { TerminalEntryLines(e) } }
    }
}
