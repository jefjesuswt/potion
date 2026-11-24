package dev.potion.ui.terminal

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.johnan.terminal.core.Osc52Policy
import com.johnan.terminal.core.TerminalConfig
import com.johnan.terminal.core.TerminalEmulator
import dev.potion.shared.data.TerminalRepository
import dev.potion.shared.protocol.HubMessage
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch

/**
 * Une el emulador VT (pinta) con la shell del hub (ejecuta): la salida de `terminal.output` entra al
 * emulador, y lo que se teclea (y las respuestas del emulador a consultas como la posición del cursor)
 * sale como `terminal.input`.
 */
class ShellSession(private val repo: TerminalRepository, private val scope: CoroutineScope) {
    val emulator = TerminalEmulator(
        TerminalConfig(maxScrollback = 5_000, osc52Policy = Osc52Policy.ALWAYS_DENY),
        onTerminalResponse = { send(it) },
    )
    var terminalId by mutableStateOf<String?>(null)
        private set
    var shell by mutableStateOf("")
        private set
    var ended by mutableStateOf(false)
        private set
    private var size = 80 to 24

    /** Abre (o retoma) la shell y la va pintando hasta que termina. Se cancela al salir de la pantalla. */
    suspend fun run(): Unit = coroutineScope {
        ended = false
        val inbox = Channel<HubMessage>(Channel.UNLIMITED)
        // Suscrito antes de abrir: lo que llegue justo después del ack no se pierde.
        val sub = launch(start = CoroutineStart.UNDISPATCHED) { repo.events.collect { inbox.send(it) } }
        val opened = size
        val info = repo.open(opened.first, opened.second)
        terminalId = info.terminalId
        if (size != opened) runCatching { repo.resize(info.terminalId, size.first, size.second) }
        shell = info.shell
        // ponytail: al retomar, la salida que cruzó con el ack puede pintarse dos veces; se arregla sola al repintar.
        emulator.resetSync()
        emulator.resizeSync(size.second, size.first)
        emulator.processOutputSync(info.backlog)
        for (m in inbox) {
            if (m is HubMessage.TerminalOutput && m.terminalId == info.terminalId) emulator.processOutputSync(m.data)
            if (m is HubMessage.TerminalExit && m.terminalId == info.terminalId) break
        }
        sub.cancel()
        ended = true
        terminalId = null
    }

    fun send(data: String) {
        val id = terminalId ?: return
        scope.launch { runCatching { repo.input(id, data) } }
    }

    fun resize(cols: Int, rows: Int) {
        if (size == cols to rows) return
        size = cols to rows
        emulator.resizeSync(rows, cols)
        val id = terminalId ?: return
        scope.launch { runCatching { repo.resize(id, cols, rows) } }
    }

    fun close() {
        val id = terminalId ?: return
        scope.launch { runCatching { repo.close(id) } }
    }
}
