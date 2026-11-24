package dev.potion.ui.terminal

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.draw.clip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.johnan.terminal.core.TerminalColorScheme
import com.johnan.terminal.ui.TerminalRenderer
import com.johnan.terminal.ui.TerminalTypographyConfig
import com.johnan.terminal.ui.TerminalUiConfig
import dev.potion.shared.data.TerminalRepository
import dev.potion.ui.resources.Res
import dev.potion.ui.resources.nerd_mono
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import org.jetbrains.compose.resources.Font

/** JetBrains Mono parcheada con los glifos de Nerd Font (iconos de prompts como starship o powerlevel). */
@Composable
fun nerdMonoFamily() = FontFamily(Font(Res.font.nerd_mono))

/**
 * La shell del equipo del hub en un emulador de terminal: colores ANSI (16/256/truecolor), cursor,
 * pantalla alternativa (htop, vim) y glifos Nerd Font. Con [extraKeys], la barra de Esc/Tab/Ctrl/flechas del móvil.
 */
@Composable
fun ShellTerminal(repo: TerminalRepository, extraKeys: Boolean, modifier: Modifier = Modifier) {
    val scope = rememberCoroutineScope()
    val session = remember(repo) { ShellSession(repo, scope) }
    val state by session.emulator.screenState.collectAsState()
    var attempt by remember { mutableIntStateOf(0) }
    var error by remember { mutableStateOf<String?>(null) }
    var measured by remember { mutableStateOf(false) }
    var ctrl by remember { mutableStateOf(false) }
    var showKeyboard by remember { mutableIntStateOf(0) }
    val focus = remember { FocusRequester() }
    val font = nerdMonoFamily()
    val config = remember(font) {
        TerminalUiConfig(typography = TerminalTypographyConfig(fontSize = 13.sp, fontFamily = font), colorScheme = TerminalColorScheme.DEFAULT)
    }
    LaunchedEffect(attempt, measured) {
        if (!measured) return@LaunchedEffect
        error = null
        runCatching { session.run() }.onFailure { error = it.message ?: "Couldn't open the terminal." }
    }
    val type = { text: String ->
        session.send(if (ctrl) withCtrl(text) else text)
        ctrl = false
    }

    Column(modifier.fillMaxSize().clip(PotionShapes.sm).background(config.colorScheme.background)) {
        Box(Modifier.weight(1f).fillMaxWidth().padding(6.dp)) {
            TerminalRenderer(
                terminalState = state,
                onInput = type,
                onArrowKey = { dir, alt -> session.send(arrowSequence(dir, session.emulator.applicationCursorKeysEnabled, ctrl, alt)); ctrl = false },
                onLog = {},
                modifier = Modifier.fillMaxSize().testTag("shell_terminal"),
                config = config,
                focusRequester = focus,
                showKeyboardSignal = showKeyboard,
                onTerminalResize = { cols, rows ->
                    session.resize(cols, rows)
                    measured = true
                },
            )
            val notice = error ?: if (session.ended) "Shell exited." else null
            if (notice != null) {
                Row(
                    Modifier.align(Alignment.BottomCenter).background(Potion.colors.surface2, PotionShapes.sm).padding(horizontal = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(notice, style = MaterialTheme.typography.bodySmall, color = Potion.colors.fg)
                    TextButton({ attempt++ }, Modifier.testTag("terminal_restart")) { Text(if (error != null) "Retry" else "New shell") }
                }
            }
        }
        if (extraKeys) ExtraKeysBar(ctrl, onKey = { key ->
            when (val seq = key.sequence(session.emulator.applicationCursorKeysEnabled, ctrl)) {
                null -> ctrl = !ctrl
                else -> { session.send(seq); ctrl = false }
            }
        }, onKeyboard = { showKeyboard++ })
    }
}

/** Barra de teclas extra (móvil): lo que el teclado del sistema no trae. Ctrl se queda pulsado para la siguiente tecla. */
@Composable
private fun ExtraKeysBar(ctrl: Boolean, onKey: (ExtraKey) -> Unit, onKeyboard: () -> Unit) {
    val c = Potion.colors
    Row(
        Modifier.fillMaxWidth().background(c.surface2).padding(horizontal = 4.dp, vertical = 2.dp).testTag("terminal_keys"),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ExtraKey.entries.forEach { key ->
            val on = key == ExtraKey.Ctrl && ctrl
            Box(
                Modifier.weight(1f)
                    .background(if (on) c.surface3 else Color.Transparent, PotionShapes.xs)
                    .testTag("key_${key.name}")
                    .then(Modifier.padding(vertical = 2.dp)),
                contentAlignment = Alignment.Center,
            ) {
                TextButton({ onKey(key) }, contentPadding = androidx.compose.foundation.layout.PaddingValues(0.dp)) {
                    Text(key.label, style = MaterialTheme.typography.labelMedium, color = if (on) c.fg else c.muted, maxLines = 1)
                }
            }
        }
        TextButton(onKeyboard, contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 6.dp)) {
            Text("⌨", color = c.muted)
        }
    }
}
