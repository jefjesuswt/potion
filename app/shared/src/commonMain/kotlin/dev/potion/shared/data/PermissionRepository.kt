package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.PermissionDecision
import dev.potion.shared.protocol.PermissionRequest
import dev.potion.shared.protocol.PermissionRespondPayload
import dev.potion.shared.protocol.Requests
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/**
 * Permisos pendientes. El hub los reenvía todos tras cada `hello`, así que al recibir `welcome`
 * se vacía la lista: lo que se resolvió mientras no estabas no se queda colgado.
 */
class PermissionRepository(private val api: HubApi, scope: CoroutineScope) {
    private val _pending = MutableStateFlow<List<PermissionRequest>>(emptyList())
    val pending: StateFlow<List<PermissionRequest>> = _pending.asStateFlow()

    init {
        scope.onMessage(api) { msg ->
            when (msg) {
                is HubMessage.Welcome -> _pending.value = emptyList()
                is HubMessage.PermissionRequested -> _pending.update { list -> list.filter { it.requestId != msg.request.requestId } + msg.request }
                is HubMessage.PermissionResolved -> remove(msg.requestId)
                else -> Unit
            }
        }
    }

    suspend fun respond(requestId: String, decision: PermissionDecision, remember: Boolean = false) {
        api.call(Requests.PermissionRespond, PermissionRespondPayload(requestId, decision, remember = remember.takeIf { it }))
        remove(requestId)
    }

    private fun remove(requestId: String) = _pending.update { list -> list.filter { it.requestId != requestId } }
}
