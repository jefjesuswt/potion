package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.ModelOption
import dev.potion.shared.protocol.Requests
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Modelos que se pueden elegir en el pie del compositor, con sus niveles de esfuerzo. */
class ModelRepository(private val api: HubApi, scope: CoroutineScope) {
    private val _models = MutableStateFlow<List<ModelOption>>(emptyList())
    val models: StateFlow<List<ModelOption>> = _models.asStateFlow()

    init {
        scope.onEachConnect(api) { refresh() }
    }

    suspend fun refresh() {
        _models.value = api.call(Requests.ModelsList, Requests.NoPayload)
    }
}
