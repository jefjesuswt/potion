package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.Requests
import dev.potion.shared.protocol.TerminalIdPayload
import dev.potion.shared.protocol.TerminalInfo
import dev.potion.shared.protocol.TerminalInputPayload
import dev.potion.shared.protocol.TerminalOpenPayload
import dev.potion.shared.protocol.TerminalResizePayload
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.filter

/**
 * La shell del equipo del hub (docs/decisions/0032). La app usa una: al volver a abrir el panel se
 * reengancha a la misma, que sigue viva en el hub aunque se corte la conexión.
 */
class TerminalRepository(private val api: HubApi) {
    private var lastId: String? = null

    /** Salida y fin de todas las shells. Suscríbete antes de [open] para no perder nada. */
    val events: Flow<HubMessage> = api.messages.filter { it is HubMessage.TerminalOutput || it is HubMessage.TerminalExit }

    /** La shell de antes si sigue viva (con lo último que escribió), o una nueva. */
    suspend fun open(cols: Int, rows: Int): TerminalInfo =
        api.call(Requests.TerminalOpen, TerminalOpenPayload(cols, rows, lastId)).also { lastId = it.terminalId }

    suspend fun input(terminalId: String, data: String) {
        api.call(Requests.TerminalInput, TerminalInputPayload(terminalId, data))
    }

    suspend fun resize(terminalId: String, cols: Int, rows: Int) {
        api.call(Requests.TerminalResize, TerminalResizePayload(terminalId, cols, rows))
    }

    suspend fun close(terminalId: String) {
        if (lastId == terminalId) lastId = null
        api.call(Requests.TerminalClose, TerminalIdPayload(terminalId))
    }
}
