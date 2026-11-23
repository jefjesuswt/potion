package dev.potion.ui.panel

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import dev.potion.ui.theme.monoFamily

/** Sección del panel (prototipo: `.rp-sec`): título pequeño a la izquierda y un dato a la derecha. */
@Composable
fun PanelSection(title: String, trailing: String? = null, content: @Composable () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(bottom = 18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(title, style = MaterialTheme.typography.labelMedium, color = Potion.colors.fg, modifier = Modifier.weight(1f))
            if (trailing != null) Text(trailing, style = MaterialTheme.typography.labelSmall)
        }
        content()
    }
}

/** Texto vacío de una sección ("Nothing yet…"). */
@Composable
fun PanelEmpty(text: String) = Text(text, style = MaterialTheme.typography.bodySmall)

/** Caja de terminal: fondo de superficie, monoespaciada. */
@Composable
fun TerminalBox(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Column(
        modifier.fillMaxWidth().background(Potion.colors.surface2, PotionShapes.sm).padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) { content() }
}

@Composable
fun TerminalLine(text: String, kind: TerminalLineKind = TerminalLineKind.Output) {
    val c = Potion.colors
    Text(
        text,
        style = MaterialTheme.typography.bodySmall.copy(fontFamily = monoFamily()),
        color = when (kind) {
            TerminalLineKind.Command -> c.fg
            TerminalLineKind.Output -> c.muted
            TerminalLineKind.Error -> c.err
            TerminalLineKind.Running -> c.info
        },
    )
}

enum class TerminalLineKind { Command, Output, Error, Running }

/** Pinta una entrada de terminal: "$ comando" y su salida (o que sigue en curso). */
@Composable
fun TerminalEntryLines(e: TerminalEntry, maxOutputLines: Int = Int.MAX_VALUE) {
    TerminalLine("$ ${e.command}", TerminalLineKind.Command)
    when {
        e.running -> TerminalLine("⋯ running", TerminalLineKind.Running)
        else -> e.output!!.lines().take(maxOutputLines).forEach { TerminalLine(it, if (e.isError) TerminalLineKind.Error else TerminalLineKind.Output) }
    }
}
