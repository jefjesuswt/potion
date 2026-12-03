package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.SessionEventEnvelope
import dev.potion.shared.session.ActivityTracker
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/**
 * Actividad en vivo de cada sesión (pensando, escribiendo, trabajando…): un [ActivityTracker] por sesión,
 * alimentado con los eventos del hub y con el historial que se carga al abrir una sesión en marcha.
 */
class SessionActivityStore(api: HubApi, scope: CoroutineScope) {
    private val _activities = MutableStateFlow<Map<String, ActivityTracker>>(emptyMap())
    val activities: StateFlow<Map<String, ActivityTracker>> = _activities.asStateFlow()

    init {
        scope.onMessage(api) { msg ->
            if (msg is HubMessage.Event) {
                val env = msg.envelope
                _activities.update { map ->
                    val cur = map[env.sessionId] ?: ActivityTracker()
                    map + (env.sessionId to cur.apply(env.seq, env.ts, env.event))
                }
            }
        }
    }

    /** Alimenta el rastreador de actividad con el historial cargado al abrir una sesión en marcha. */
    fun applyHistory(sessionId: String, envs: List<SessionEventEnvelope>) {
        if (envs.isEmpty()) return
        _activities.update { map ->
            val cur = map[sessionId] ?: ActivityTracker()
            map + (sessionId to cur.applyAll(envs))
        }
    }
}
