package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.Quota
import dev.potion.shared.protocol.Requests
import dev.potion.shared.protocol.RuntimeUsage
import dev.potion.shared.protocol.RuntimeUsagePayload
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Cuota de 5 h y 7 días de la cuenta de Claude (la comparten todas sus sesiones), que llega sola por
 * eventos; y el uso de otros runtimes (opencode), que se pide cuando se quiere ver.
 */
class QuotaRepository(private val api: HubApi, scope: CoroutineScope) {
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

    /** null: el hub no conoce ese runtime o no sabe dar su uso. */
    suspend fun runtimeUsage(runtime: String): RuntimeUsage? = api.call(Requests.RuntimeUsageGet, RuntimeUsagePayload(runtime))
}
