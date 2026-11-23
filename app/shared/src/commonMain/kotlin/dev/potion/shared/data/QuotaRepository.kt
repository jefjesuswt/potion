package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.Quota
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Cuota de 5 h y 7 días de la cuenta (la comparten todas las sesiones). */
class QuotaRepository(api: HubApi, scope: CoroutineScope) {
    private val _quota = MutableStateFlow<Quota?>(null)
    val quota: StateFlow<Quota?> = _quota.asStateFlow()

    init {
        scope.onMessage(api) { msg ->
            when (msg) {
                is HubMessage.Welcome -> msg.quota?.let { _quota.value = it }
                is HubMessage.QuotaChanged -> _quota.value = msg.quota
                else -> Unit
            }
        }
    }
}
