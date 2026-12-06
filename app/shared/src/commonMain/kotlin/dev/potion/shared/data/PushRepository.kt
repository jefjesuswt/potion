package dev.potion.shared.data

import dev.potion.shared.client.HubClient
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.PushPayload
import dev.potion.shared.protocol.PushStatus
import dev.potion.shared.protocol.Requests
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.launch

/**
 * Avisos push del hub (decisión 0052). El hub solo manda `push.notify` a conexiones
 * Android en segundo plano; si llega justo al pasar a primer plano, aquí se descarta.
 * El servicio en primer plano de Android lo escucha y pinta la notificación local.
 */
class PushRepository(
    private val hub: HubClient,
    scope: CoroutineScope,
    private val isForeground: () -> Boolean = hub::isForeground,
) {
    private val _events = MutableSharedFlow<PushEvent>(extraBufferCapacity = 64)
    val events: SharedFlow<PushEvent> = _events.asSharedFlow()

    init {
        scope.launch {
            hub.messages.collect { msg ->
                when (msg) {
                    // La prueba de Ajustes llega aunque la app esté abierta: no respeta la presencia.
                    is HubMessage.PushNotify -> if (!isForeground() || msg.payload.tag.startsWith("test:")) _events.emit(PushEvent.Notify(msg.payload))
                    is HubMessage.PushCancel -> _events.emit(PushEvent.Cancel(msg.tag))
                    else -> Unit
                }
            }
        }
    }

    /** Aviso de prueba: llega aunque la app esté abierta (no respeta la presencia). */
    suspend fun test() {
        hub.call(Requests.PushTest, Requests.NoPayload)
    }

    /** Estado del push del hub; null si el hub es anterior a la 0052 (hub antiguo). */
    suspend fun status(): PushStatus? = runCatching {
        hub.call(Requests.PushStatus, Requests.NoPayload)
    }.getOrNull()
}

sealed interface PushEvent {
    data class Notify(val payload: PushPayload) : PushEvent
    data class Cancel(val tag: String) : PushEvent
}
