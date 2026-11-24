package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.DebateClosePayload
import dev.potion.shared.protocol.DebateStartPayload
import dev.potion.shared.protocol.DebateSteerPayload
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.Requests
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/** Los debates en grupo. Se recargan al conectar y se actualizan con `debate.changed` (cada turno). */
class DebateRepository(private val api: HubApi, scope: CoroutineScope) {
    private val _debates = MutableStateFlow<List<Debate>>(emptyList())
    val debates: StateFlow<List<Debate>> = _debates.asStateFlow()

    init {
        scope.onMessage(api) { msg -> if (msg is HubMessage.DebateChanged) upsert(msg.debate) }
        scope.onEachConnect(api) { _debates.value = api.call(Requests.DebatesList, kotlinx.serialization.json.JsonObject(emptyMap())) }
    }

    suspend fun start(topic: String, personaIds: List<String>, maxTurns: Int): Debate =
        api.call(Requests.DebateStart, DebateStartPayload(topic, personaIds, maxTurns)).also(::upsert)

    suspend fun close(debateId: String): Debate = api.call(Requests.DebateClose, DebateClosePayload(debateId)).also(::upsert)

    suspend fun steer(debateId: String, text: String, extraTurns: Int? = null): Debate =
        api.call(Requests.DebateSteer, DebateSteerPayload(debateId, text, extraTurns)).also(::upsert)

    private fun upsert(d: Debate) = _debates.update { list ->
        if (list.any { it.id == d.id }) list.map { if (it.id == d.id) d else it } else listOf(d) + list
    }
}
