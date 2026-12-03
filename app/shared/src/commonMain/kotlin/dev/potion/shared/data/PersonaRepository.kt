package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.EvalResult
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.EvalRunPayload
import dev.potion.shared.protocol.EvalsListPayload
import dev.potion.shared.protocol.PersonaIdPayload
import dev.potion.shared.protocol.PersonaProfile
import dev.potion.shared.protocol.PersonaSavePayload
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.Requests
import dev.potion.shared.protocol.UserProfile
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

class PersonaRepository(private val api: HubApi, scope: CoroutineScope) {
    private val _personas = MutableStateFlow<List<PersonaSummary>>(emptyList())
    val personas: StateFlow<List<PersonaSummary>> = _personas.asStateFlow()

    init {
        scope.onMessage(api) { msg -> if (msg is HubMessage.PersonasChanged) _personas.value = msg.personas }
        scope.onEachConnect(api) { refresh() }
    }

    suspend fun profile(id: String): PersonaProfile = api.call(Requests.PersonaGet, PersonaIdPayload(id))

    /** Crea o reescribe la persona y recarga la lista. */
    suspend fun save(profile: PersonaProfile, create: Boolean): PersonaSummary =
        api.call(Requests.PersonaSave, PersonaSavePayload(profile, create)).also { refresh() }

    /** USER.md, compartido por todas las personas. */
    suspend fun userProfile(): String = api.call(Requests.UserGet, Requests.NoPayload).text

    suspend fun saveUserProfile(text: String) {
        api.call(Requests.UserSave, UserProfile(text))
    }

    suspend fun refresh() {
        _personas.value = api.call(Requests.PersonasList, Requests.NoPayload)
    }

    /** Últimos evals guardados en el hub (opcionalmente filtrados por persona). */
    suspend fun evals(personaId: String? = null): List<EvalResult> =
        api.call(Requests.EvalsList, EvalsListPayload(personaId))

    /** Lanza un eval a ciegas entre dos variantes de `soul.md`. */
    suspend fun runEval(request: EvalRunPayload): EvalResult =
        api.call(Requests.EvalsRun, request)
}
