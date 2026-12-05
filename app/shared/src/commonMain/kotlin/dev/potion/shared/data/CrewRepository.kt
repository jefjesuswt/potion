package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.Requests
import dev.potion.shared.protocol.SessionCrew
import dev.potion.shared.protocol.SessionIdPayload
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update

/**
 * Plan y subagentes por sesión (`session.crew`, docs/features/plan-y-subagentes.md). Se pide al abrir una sesión
 * con [refresh] y se mantiene al día con el aviso `session.crew`; al reconectar se vuelven a pedir las ya vistas.
 */
class CrewRepository(private val api: HubApi, scope: CoroutineScope) {
    private val _crews = MutableStateFlow<Map<String, SessionCrew>>(emptyMap())
    val crews: StateFlow<Map<String, SessionCrew>> = _crews.asStateFlow()

    init {
        scope.onMessage(api) { msg -> if (msg is HubMessage.SessionCrew) put(msg.crew) }
        scope.onEachConnect(api) { _crews.value.keys.forEach { id -> runCatching { refresh(id) } } }
    }

    suspend fun refresh(sessionId: String): SessionCrew =
        api.call(Requests.SessionCrew, SessionIdPayload(sessionId)).also { put(it) }

    /** El plan y los subagentes de [sessionId]; null hasta que llegan. */
    fun of(sessionId: String): Flow<SessionCrew?> = crews.map { it[sessionId] }.distinctUntilChanged()

    private fun put(crew: SessionCrew) = _crews.update { it + (crew.sessionId to crew) }
}
