package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.Requests
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

class PersonaRepository(private val api: HubApi, scope: CoroutineScope) {
    private val _personas = MutableStateFlow<List<PersonaSummary>>(emptyList())
    val personas: StateFlow<List<PersonaSummary>> = _personas.asStateFlow()

    init {
        scope.onEachConnect(api) { refresh() }
    }

    suspend fun refresh() {
        _personas.value = api.call(Requests.PersonasList, Requests.NoPayload)
    }
}
