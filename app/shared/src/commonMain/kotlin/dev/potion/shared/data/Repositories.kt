package dev.potion.shared.data

import dev.potion.shared.client.ConnectionState
import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.HubMessage
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

/** Ejecuta [block] cada vez que la conexión queda autenticada (al arrancar y tras cada reconexión). */
internal fun CoroutineScope.onEachConnect(api: HubApi, block: suspend () -> Unit) = launch {
    api.connection.map { it is ConnectionState.Connected }.distinctUntilChanged().filter { it }.collect {
        runCatching { block() }
    }
}

/**
 * Se suscribe a los mensajes del hub antes de que llegue ninguno (UNDISPATCHED): así un repositorio
 * creado antes de conectar no se pierde el replay.
 */
internal fun CoroutineScope.onMessage(api: HubApi, handle: suspend (HubMessage) -> Unit) =
    launch(start = CoroutineStart.UNDISPATCHED) { api.messages.collect { handle(it) } }
