package dev.potion.ui.terminal

import androidx.compose.foundation.background
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.sp
import com.johnan.terminal.core.TerminalColorScheme
import com.johnan.terminal.core.TerminalEmulator
import com.johnan.terminal.ui.TerminalRenderer
import com.johnan.terminal.ui.TerminalTypographyConfig
import com.johnan.terminal.ui.TerminalUiConfig
import dev.potion.ui.theme.PotionShapes

/**
 * Pinta [text] (con sus secuencias de escape: colores, `\r` de barras de progreso) como lo haría una
 * terminal, sin teclado. Para la salida de un comando que no es nuestro, como una tarea en segundo plano.
 */
@Composable
fun ReadOnlyTerminal(text: String, modifier: Modifier = Modifier) {
    val emulator = remember { TerminalEmulator() }
    val state by emulator.screenState.collectAsState()
    remember(text) {
        emulator.resetSync()
        // La salida de un comando no lleva \r antes de cada \n: sin él, cada línea empezaría donde acabó la anterior.
        emulator.processOutputSync(text.replace("\r\n", "\n").replace("\n", "\r\n"))
    }
    val font = nerdMonoFamily()
    val config = remember(font) { TerminalUiConfig(typography = TerminalTypographyConfig(fontSize = 12.sp, fontFamily = font), colorScheme = TerminalColorScheme.DEFAULT) }
    TerminalRenderer(
        terminalState = state,
        onInput = {},
        onArrowKey = { _, _ -> },
        onLog = {},
        modifier = modifier.background(config.colorScheme.background, PotionShapes.sm),
        config = config,
        enabled = false,
        onTerminalResize = { cols, rows -> emulator.resizeSync(rows, cols) },
    )
}
