package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.Requests
import dev.potion.shared.protocol.SessionEventEnvelope
import dev.potion.shared.protocol.SessionHistoryPayload
import dev.potion.shared.transcript.Transcript
import dev.potion.shared.transcript.TranscriptReducer
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * Conversaciones de las sesiones abiertas en la app. Una sesión se carga la primera vez que se abre
 * (`session.history`); desde entonces se le aplican los eventos en directo. Los eventos que llegan
 * mientras se carga el historial se guardan y se aplican después: el reductor descarta los repetidos.
 */
class TranscriptRepository(
    private val api: HubApi,
    scope: CoroutineScope,
    private val onHistory: (String, List<SessionEventEnvelope>) -> Unit = { _, _ -> },
) {
    private val flows = mutableMapOf<String, MutableStateFlow<Transcript>>()
    private val loading = mutableMapOf<String, MutableList<SessionEventEnvelope>>()
    private val lock = Mutex()

    init {
        scope.onMessage(api) { msg -> if (msg is HubMessage.Event) onLive(msg.envelope) }
        // Tras una reconexión larga el replay puede no bastar: recargamos lo que está abierto.
        scope.onEachConnect(api) { lock.withLock { flows.keys.toList() }.forEach { load(it) } }
    }

    /** La conversación de [sessionId]. La primera llamada lanza la carga del historial. */
    suspend fun open(sessionId: String): StateFlow<Transcript> {
        val (flow, isNew) = lock.withLock {
            val existing = flows[sessionId]
            if (existing == null) loading[sessionId] = mutableListOf() // antes de soltar el lock: ningún evento se cuela
            (existing ?: MutableStateFlow(Transcript.Empty).also { flows[sessionId] = it }) to (existing == null)
        }
        if (isNew) runCatching { load(sessionId) }
        return flow.asStateFlow()
    }

    private suspend fun load(sessionId: String) {
        lock.withLock { loading.getOrPut(sessionId) { mutableListOf() } }
        try {
            val history = api.call(Requests.SessionHistory, SessionHistoryPayload(sessionId, limit = 1000))
            onHistory(sessionId, history)
            lock.withLock {
                val buffered = loading.remove(sessionId).orEmpty()
                val flow = flows[sessionId] ?: return
                flow.value = TranscriptReducer.reduceAll(TranscriptReducer.reduceAll(flow.value, history), buffered)
            }
        } finally {
            lock.withLock { loading.remove(sessionId) }
        }
    }

    private suspend fun onLive(env: SessionEventEnvelope) = lock.withLock {
        val buffer = loading[env.sessionId]
        if (buffer != null) buffer += env
        else flows[env.sessionId]?.let { it.value = TranscriptReducer.reduce(it.value, env) }
    }
}
