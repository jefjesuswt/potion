package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.DebateClosePayload
import dev.potion.shared.protocol.DebateIdPayload
import dev.potion.shared.protocol.DebateOutcomeResolvePayload
import dev.potion.shared.protocol.DebateOutcomeUpdatePayload
import dev.potion.shared.protocol.DebateStartPayload
import dev.potion.shared.protocol.DebateSteerPayload
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.Requests
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.json.JsonObject

/** Los debates en grupo. Se recargan al conectar y se actualizan con `debate.changed` (cada turno). */
class DebateRepository(private val api: HubApi, scope: CoroutineScope) {
    private val _debates = MutableStateFlow<List<Debate>>(emptyList())
    val debates: StateFlow<List<Debate>> = _debates.asStateFlow()

    init {
        scope.onMessage(api) { msg -> if (msg is HubMessage.DebateChanged) upsert(msg.debate) }
        scope.onEachConnect(api) { _debates.value = api.call(Requests.DebatesList, kotlinx.serialization.json.JsonObject(emptyMap())) }
    }

    suspend fun start(p: DebateStartPayload): Debate = api.call(Requests.DebateStart, p).also(::upsert)

    /** [withOutcome] false: «Close without result». */
    suspend fun close(debateId: String, withOutcome: Boolean = true): Debate =
        api.call(Requests.DebateClose, DebateClosePayload(debateId, withOutcome)).also(::upsert)

    suspend fun updateOutcome(debateId: String, draft: JsonObject): Debate =
        api.call(Requests.DebateOutcomeUpdate, DebateOutcomeUpdatePayload(debateId, draft)).also(::upsert)

    /** Aprueba (y aplica) o descarta el resultado propuesto. */
    suspend fun resolveOutcome(debateId: String, approve: Boolean): Debate =
        api.call(Requests.DebateOutcomeResolve, DebateOutcomeResolvePayload(debateId, if (approve) "approve" else "discard")).also(::upsert)

    suspend fun redraftOutcome(debateId: String): Debate = api.call(Requests.DebateOutcomeRedraft, DebateIdPayload(debateId)).also(::upsert)

    suspend fun steer(debateId: String, text: String, extraTurns: Int? = null): Debate =
        api.call(Requests.DebateSteer, DebateSteerPayload(debateId, text, extraTurns)).also(::upsert)

    private fun upsert(d: Debate) = _debates.update { list ->
        if (list.any { it.id == d.id }) list.map { if (it.id == d.id) d else it } else listOf(d) + list
    }
}
