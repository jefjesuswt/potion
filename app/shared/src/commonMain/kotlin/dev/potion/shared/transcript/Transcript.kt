package dev.potion.shared.transcript

import dev.potion.shared.protocol.AttachmentInfo
import dev.potion.shared.protocol.MessageFrom
import dev.potion.shared.protocol.SessionEvent
import dev.potion.shared.protocol.SessionEvent.TurnEnd.Outcome
import dev.potion.shared.protocol.SessionEvent.UserMessage.Mode
import dev.potion.shared.protocol.SessionEventEnvelope

/** Lo que la pantalla de chat dibuja: la conversación ya plegada a partir de los eventos. */
sealed interface TranscriptItem {
    val key: String
    val ts: Long

    /** [from]: null = tuyo; si no, de otro agente o un aviso de Potion. */
    data class User(override val key: String, val text: String, val mode: Mode, override val ts: Long, val from: MessageFrom? = null, val attachments: List<AttachmentInfo> = emptyList()) : TranscriptItem
    data class Agent(val messageId: String, val text: String, val streaming: Boolean, override val ts: Long) : TranscriptItem {
        override val key get() = "m:$messageId"
    }
    data class Tool(
        val toolUseId: String,
        val name: String,
        val summary: String,
        val result: String? = null,
        val isError: Boolean = false,
        override val ts: Long,
        /** La salida completa (con saltos de línea); si el hub no la manda, el resumen. */
        val output: String? = null,
    ) : TranscriptItem {
        override val key get() = "t:$toolUseId"
        val running get() = result == null
    }
    /** [contextTokens]: estimación del contexto que ocupa la conversación al cerrar el turno. */
    data class TurnEnded(override val key: String, val outcome: Outcome, val costUsd: Double, override val ts: Long, val contextTokens: Long = 0) : TranscriptItem
    data class Failure(override val key: String, val message: String, override val ts: Long) : TranscriptItem
}

data class Transcript(val items: List<TranscriptItem> = emptyList(), val lastSeq: Long = 0) {
    /** Contexto usado según el último turno terminado (0 si aún no hay ninguno). */
    val contextTokens: Long get() = items.lastOrNull { it is TranscriptItem.TurnEnded && it.contextTokens > 0 }?.let { (it as TranscriptItem.TurnEnded).contextTokens } ?: 0

    companion object { val Empty = Transcript() }
}

/**
 * Pliega eventos de sesión en una [Transcript]. Es pura: el historial y el directo pasan por aquí,
 * y un evento con `seq` ya visto se ignora (el historial y el replay se solapan).
 */
object TranscriptReducer {
    fun reduce(t: Transcript, env: SessionEventEnvelope): Transcript {
        val seq = env.seq
        if (seq != null && seq <= t.lastSeq) return t
        val items = apply(t.items, env, seq)
        return Transcript(items, seq ?: t.lastSeq)
    }

    fun reduceAll(t: Transcript, envs: Iterable<SessionEventEnvelope>): Transcript = envs.fold(t, ::reduce)

    private fun apply(items: List<TranscriptItem>, env: SessionEventEnvelope, seq: Long?): List<TranscriptItem> {
        val key = "s:${seq ?: env.ts}"
        return when (val e = env.event) {
            is SessionEvent.UserMessage -> items + TranscriptItem.User(key, e.text, e.mode, env.ts, e.from, e.attachments)
            is SessionEvent.TextDelta -> upsertAgent(items, e.messageId, env.ts) { old -> old.copy(text = old.text + e.delta, streaming = true) }
            is SessionEvent.Text -> finalText(items, e, env.ts)
            is SessionEvent.ToolUse -> items + TranscriptItem.Tool(e.toolUseId, e.name, e.summary, ts = env.ts)
            is SessionEvent.ToolResult -> items.map {
                if (it is TranscriptItem.Tool && it.toolUseId == e.toolUseId) it.copy(result = e.summary, isError = e.isError, output = e.output ?: e.summary) else it
            }
            is SessionEvent.TurnEnd -> closeStreaming(items) + TranscriptItem.TurnEnded(key, e.outcome, e.costUsd, env.ts, contextOf(e))
            is SessionEvent.RuntimeError -> closeStreaming(items) + TranscriptItem.Failure(key, e.message, env.ts)
        }
    }

    private fun upsertAgent(
        items: List<TranscriptItem>,
        messageId: String,
        ts: Long,
        change: (TranscriptItem.Agent) -> TranscriptItem.Agent,
    ): List<TranscriptItem> {
        val i = items.indexOfFirst { it is TranscriptItem.Agent && it.messageId == messageId }
        if (i < 0) return items + change(TranscriptItem.Agent(messageId, "", streaming = true, ts = ts))
        return items.toMutableList().also { it[i] = change(it[i] as TranscriptItem.Agent) }
    }

    /**
     * El texto final sustituye a sus deltas. Si no casa por id (pasa al interrumpir: el SDK cierra el mensaje
     * con otro id), sustituye al mensaje que se estaba escribiendo, para no mostrar el texto dos veces.
     */
    private fun finalText(items: List<TranscriptItem>, e: SessionEvent.Text, ts: Long): List<TranscriptItem> {
        val known = items.any { it is TranscriptItem.Agent && it.messageId == e.messageId }
        val streaming = items.indexOfLast { it is TranscriptItem.Agent && it.streaming }
        if (!known && streaming >= 0) {
            return items.toMutableList().also { it[streaming] = TranscriptItem.Agent(e.messageId, e.text, streaming = false, ts = ts) }
        }
        return upsertAgent(items, e.messageId, ts) { old -> old.copy(text = e.text, streaming = false) }
    }

    /**
     * El `usage` de un turno suma todas sus llamadas al modelo, y cada llamada vuelve a leer la conversación.
     * Dividir por el número de llamadas da una estimación razonable de lo que ocupa una.
     */
    private fun contextOf(e: SessionEvent.TurnEnd): Long {
        val u = e.usage
        return (u.inputTokens + u.cacheReadTokens + u.cacheCreationTokens) / e.numTurns.coerceAtLeast(1)
    }

    /** Un turno que termina (o falla) sin el `text` final deja de mostrarse como "escribiendo". */
    private fun closeStreaming(items: List<TranscriptItem>) =
        items.map { if (it is TranscriptItem.Agent && it.streaming) it.copy(streaming = false) else it }
}
