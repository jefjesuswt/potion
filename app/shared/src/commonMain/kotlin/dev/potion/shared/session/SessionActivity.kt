package dev.potion.shared.session

import dev.potion.shared.protocol.SessionEvent
import dev.potion.shared.protocol.SessionEvent.TurnEnd.Outcome
import dev.potion.shared.protocol.SessionEventEnvelope
import dev.potion.shared.protocol.SessionState

/** Cuánto tiempo mantiene `Writing` un evento `text` finalizado (ms). */
const val WRITING_WINDOW_MS: Long = 1_500L

/** Cuánto tiempo mantiene `Done` (saltito + destellos) un `turn_end` exitoso antes de volver a `Idle` (ms). */
const val DONE_WINDOW_MS: Long = 2_200L

/** Matiz de [SessionActivity.Working] según el nombre de la herramienta activa. */
enum class WorkKind(val tag: String) {
    /** Read, Grep, Glob, WebFetch, WebSearch. */
    Reading("reading"),
    /** Edit, Write, MultiEdit, NotebookEdit. */
    Editing("editing"),
    /** Bash y el resto de herramientas. */
    Running("running"),
    ;

    companion object {
        fun classify(toolName: String): WorkKind = when (toolName) {
            "Read", "Grep", "Glob", "WebFetch", "WebSearch",
            "read", "grep", "glob", "web_fetch", "web_search", "webfetch", "websearch" -> Reading
            "Edit", "Write", "MultiEdit", "NotebookEdit",
            "edit", "write", "multi_edit", "notebook_edit", "multiedit", "notebookedit" -> Editing
            else -> Running
        }
    }
}

/** Actividad de alto nivel derivada del estado de una sesión, sus prompts pendientes y sus eventos. */
sealed interface SessionActivity {
    /** Valor legible por máquina expuesto en el test tag `mascot_activity`. */
    val tag: String

    /** Prioridad al resumir varias sesiones de una persona en la barra lateral. */
    val headlinePriority: Int

    data object Idle : SessionActivity {
        override val tag = "idle"
        override val headlinePriority = 0
    }

    data object Starting : SessionActivity {
        override val tag = "starting"
        override val headlinePriority = 3
    }

    data object Thinking : SessionActivity {
        override val tag = "thinking"
        override val headlinePriority = 4
    }

    data object Writing : SessionActivity {
        override val tag = "writing"
        override val headlinePriority = 4
    }

    data class Working(val kind: WorkKind) : SessionActivity {
        override val tag = "working:${kind.tag}"
        override val headlinePriority = 4
    }

    data object WaitingPermission : SessionActivity {
        override val tag = "waiting_permission"
        override val headlinePriority = 5
    }

    data object Done : SessionActivity {
        override val tag = "done"
        override val headlinePriority = 2
    }

    data object Error : SessionActivity {
        override val tag = "error"
        override val headlinePriority = 1
    }

    data object Stopped : SessionActivity {
        override val tag = "stopped"
        override val headlinePriority = 0
    }
}

/** Plegado incremental de los eventos de una sesión para resolver [SessionActivity] (espejo de GPUI `ActivityTracker`). */
data class ActivityTracker(
    val openTools: List<Pair<String, String>> = emptyList(),
    val lastTextDeltaMs: Long? = null,
    val lastTextMs: Long? = null,
    val lastTurnEnd: Pair<Outcome, Long>? = null,
    val lastSeq: Long = 0L,
) {
    /** Aplica un evento usando [ts] (epoch ms). Descarta duplicados cuando [seq] ya se vio. */
    fun apply(seq: Long?, ts: Long, event: SessionEvent): ActivityTracker {
        val nextSeq = if (seq != null) {
            if (seq <= lastSeq) return this
            seq
        } else {
            lastSeq
        }
        return when (event) {
            is SessionEvent.UserMessage -> ActivityTracker(lastSeq = nextSeq)
            is SessionEvent.TextDelta -> copy(lastTextDeltaMs = ts, lastTurnEnd = null, lastSeq = nextSeq)
            is SessionEvent.Text -> copy(lastTextMs = ts, lastTextDeltaMs = null, lastTurnEnd = null, lastSeq = nextSeq)
            is SessionEvent.ToolUse -> {
                val updated = if (openTools.any { it.first == event.toolUseId }) openTools else openTools + (event.toolUseId to event.name)
                copy(openTools = updated, lastTurnEnd = null, lastSeq = nextSeq)
            }
            is SessionEvent.ToolResult -> {
                val remaining = openTools.filterNot { it.first == event.toolUseId }
                if (remaining.isEmpty()) {
                    copy(openTools = emptyList(), lastTextDeltaMs = null, lastTextMs = null, lastSeq = nextSeq)
                } else {
                    copy(openTools = remaining, lastSeq = nextSeq)
                }
            }
            is SessionEvent.TurnEnd -> ActivityTracker(lastTurnEnd = event.outcome to ts, lastSeq = nextSeq)
            is SessionEvent.RuntimeError -> copy(openTools = emptyList(), lastTextDeltaMs = null, lastTextMs = null, lastSeq = nextSeq)
        }
    }

    fun applyAll(envs: Iterable<SessionEventEnvelope>): ActivityTracker =
        envs.fold(this) { acc, env -> acc.apply(env.seq, env.ts, env.event) }

    /** Resuelve la actividad actual en [nowMs] (epoch ms). */
    fun resolve(state: SessionState, waitingForUser: Boolean, nowMs: Long): SessionActivity {
        if (waitingForUser || state == SessionState.WaitingPermission) {
            return SessionActivity.WaitingPermission
        }
        return when (state) {
            SessionState.Queued, SessionState.Starting -> SessionActivity.Starting
            SessionState.Error -> SessionActivity.Error
            SessionState.Stopped -> SessionActivity.Stopped
            SessionState.Idle -> if (isRecentlyDone(nowMs)) SessionActivity.Done else SessionActivity.Idle
            SessionState.Running -> when {
                isRecentlyDone(nowMs) -> SessionActivity.Done
                openTools.isNotEmpty() -> SessionActivity.Working(WorkKind.classify(openTools.last().second))
                lastTextDeltaMs != null || (lastTextMs != null && nowMs >= lastTextMs && nowMs - lastTextMs < WRITING_WINDOW_MS) ->
                    SessionActivity.Writing
                else -> SessionActivity.Thinking
            }
            SessionState.WaitingPermission -> SessionActivity.WaitingPermission
        }
    }

    /** Próximo instante (epoch ms) en que expira la ventana `Writing` o `Done`, o null si no hay ninguno pendiente. */
    fun nextTransitionMs(state: SessionState, nowMs: Long): Long? {
        if (state == SessionState.Idle || state == SessionState.Running) {
            val done = lastTurnEnd
            if (done != null && done.first == Outcome.Success) {
                val end = done.second + DONE_WINDOW_MS
                if (nowMs >= done.second && nowMs < end) return end
            }
        }
        if (state == SessionState.Running && openTools.isEmpty() && lastTextDeltaMs == null) {
            val t = lastTextMs
            if (t != null) {
                val end = t + WRITING_WINDOW_MS
                if (nowMs >= t && nowMs < end) return end
            }
        }
        return null
    }

    private fun isRecentlyDone(nowMs: Long): Boolean {
        val done = lastTurnEnd ?: return false
        return done.first == Outcome.Success && nowMs >= done.second && nowMs - done.second < DONE_WINDOW_MS
    }
}

/** Función pura que calcula [SessionActivity] a partir del estado de sesión, sus eventos y [nowMs]. */
fun sessionActivity(
    state: SessionState,
    events: List<SessionEventEnvelope>,
    waitingForUser: Boolean,
    nowMs: Long,
): SessionActivity = ActivityTracker().applyAll(events).resolve(state, waitingForUser, nowMs)
