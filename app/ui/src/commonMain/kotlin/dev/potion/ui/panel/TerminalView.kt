package dev.potion.ui.panel

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.potion.shared.transcript.Transcript

/** Terminal: los comandos Bash de la sesión con su salida, siguiendo al último. */
@Composable
fun TerminalView(transcript: Transcript, modifier: Modifier = Modifier) {
    val entries = terminalEntries(transcript)
    val list = rememberLazyListState()
    LaunchedEffect(entries.size, entries.lastOrNull()?.output) { if (entries.isNotEmpty()) list.animateScrollToItem(entries.lastIndex) }
    if (entries.isEmpty()) return PanelEmpty("No commands in this session yet.")
    LazyColumn(modifier.fillMaxSize(), state = list, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        items(entries, key = { it.key }) { e -> TerminalBox { TerminalEntryLines(e) } }
    }
}
