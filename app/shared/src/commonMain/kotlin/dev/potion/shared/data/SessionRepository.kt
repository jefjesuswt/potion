package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.Requests
import dev.potion.shared.protocol.SendMode
import dev.potion.shared.protocol.SessionEvent
import dev.potion.shared.protocol.SessionEventEnvelope
import dev.potion.shared.protocol.SessionInterruptPayload
import dev.potion.shared.protocol.SessionSettings
import dev.potion.shared.protocol.sessionConfigurePayload
import dev.potion.shared.protocol.SessionSendPayload
import dev.potion.shared.protocol.SessionStartPayload
import dev.potion.shared.protocol.SessionStopPayload
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.protocol.SessionsListPayload
import dev.potion.shared.session.ActivityTracker
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/** Lista de sesiones (las más recientes primero) y las órdenes sobre una sesión. */
class SessionRepository(private val api: HubApi, scope: CoroutineScope) {
    private val _sessions = MutableStateFlow<List<SessionSummary>>(emptyList())
    val sessions: StateFlow<List<SessionSummary>> = _sessions.asStateFlow()

    private val _activities = MutableStateFlow<Map<String, ActivityTracker>>(emptyMap())
    val activities: StateFlow<Map<String, ActivityTracker>> = _activities.asStateFlow()

    init {
        scope.onMessage(api) { msg ->
            // Una sesión que no conocemos (p. ej. un worker que lanzó el coordinador): pedimos la lista otra vez.
            val sessionId = (msg as? HubMessage.Status)?.sessionId ?: (msg as? HubMessage.Event)?.envelope?.sessionId
            if (sessionId != null && _sessions.value.none { it.id == sessionId }) runCatching { refresh() }
            when (msg) {
                is HubMessage.Status -> _sessions.update { list -> list.map { if (it.id == msg.sessionId) it.copy(state = msg.state, title = msg.title ?: it.title) else it } }
                is HubMessage.Event -> {
                    val env = msg.envelope
                    _sessions.update { list ->
                        list.map { if (it.id == env.sessionId) it.withEvent(env.ts, env.event) else it }.sortedByRecent()
                    }
                    _activities.update { map ->
                        val cur = map[env.sessionId] ?: ActivityTracker()
                        map + (env.sessionId to cur.apply(env.seq, env.ts, env.event))
                    }
                }
                else -> Unit
            }
        }
        scope.onEachConnect(api) { refresh() }
    }

    /** Alimenta el rastreador de actividad con el historial cargado al abrir una sesión en marcha. */
    fun applyHistory(sessionId: String, envs: List<SessionEventEnvelope>) {
        if (envs.isEmpty()) return
        _activities.update { map ->
            val cur = map[sessionId] ?: ActivityTracker()
            map + (sessionId to cur.applyAll(envs))
        }
    }

    suspend fun refresh() {
        _sessions.value = api.call(Requests.SessionsList, SessionsListPayload()).sortedByRecent()
    }

    /** [projectDir] null = sesión sin entorno (solo chatear). [settings] null = los de la persona. */
    suspend fun start(personaId: String, projectDir: String?, text: String?, title: String? = null, settings: SessionSettings? = null): SessionSummary {
        val s = api.call(
            Requests.SessionStart,
            SessionStartPayload(personaId, projectDir, title, text?.takeIf { it.isNotBlank() }, settings?.model, settings?.effort, settings?.permissionMode),
        )
        upsert(s)
        return s
    }

    /** Inserta o actualiza una sesión ya creada en el hub (p. ej. tras `loose.continue`). */
    fun upsert(s: SessionSummary) {
        _sessions.update { list -> (listOf(s) + list.filter { it.id != s.id }).sortedByRecent() }
    }

    /** Cambia modelo, esfuerzo o modo; si la sesión está viva, el hub lo aplica en el acto. */
    suspend fun configure(sessionId: String, settings: SessionSettings) {
        val s = api.call(Requests.SessionConfigure, sessionConfigurePayload(sessionId, settings))
        _sessions.update { list -> list.map { if (it.id == s.id) s else it } }
    }

    suspend fun send(sessionId: String, text: String, mode: SendMode) {
        api.call(Requests.SessionSend, SessionSendPayload(sessionId, text, mode))
    }

    suspend fun interrupt(sessionId: String, text: String? = null) {
        api.call(Requests.SessionInterrupt, SessionInterruptPayload(sessionId, text?.takeIf { it.isNotBlank() }))
    }

    suspend fun stop(sessionId: String) {
        api.call(Requests.SessionStop, SessionStopPayload(sessionId))
    }

    private fun List<SessionSummary>.sortedByRecent() = sortedByDescending { it.updatedAt }
}

/** La sesión tras un evento: más reciente y, si es un mensaje, con él como vista previa. */
fun SessionSummary.withEvent(ts: Long, event: SessionEvent): SessionSummary {
    val text = when (event) {
        is SessionEvent.UserMessage -> event.text
        is SessionEvent.Text -> event.text
        else -> null
    }
    return copy(updatedAt = maxOf(updatedAt, ts), preview = text?.take(PREVIEW_MAX) ?: preview)
}

/** Lo mismo que recorta el hub. */
private const val PREVIEW_MAX = 200
