package dev.potion.shared.protocol

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

/** Eventos normalizados de una sesión (hub/src/protocol/session-event.ts). El discriminador es `kind`. */
@Serializable
sealed interface SessionEvent {
    @Serializable @SerialName("user_message")
    /** [from]: quién lo escribió si no fuiste tú (docs/features/mensajes-del-sistema.md); null = tuyo. */
    data class UserMessage(val text: String, val mode: Mode, val from: MessageFrom? = null, val attachments: List<AttachmentInfo> = emptyList(), val command: String? = null) : SessionEvent {
        @Serializable
        enum class Mode { @SerialName("steer") Steer, @SerialName("queue") Queue, @SerialName("interrupt") Interrupt }
    }

    /** Efímero: llega en vivo con `seq: null` y no se guarda en el historial. */
    @Serializable @SerialName("text_delta")
    data class TextDelta(val messageId: String, val delta: String) : SessionEvent

    @Serializable @SerialName("text")
    data class Text(val messageId: String, val text: String) : SessionEvent

    @Serializable @SerialName("tool_use")
    data class ToolUse(val toolUseId: String, val name: String, val summary: String, val input: JsonElement? = null) : SessionEvent

    @Serializable @SerialName("tool_result")
    /** [summary]: una línea para el chat. [output]: la salida con sus líneas, para la terminal (falta en eventos antiguos). */
    data class ToolResult(val toolUseId: String, val isError: Boolean, val summary: String, val output: String? = null) : SessionEvent

    @Serializable @SerialName("turn_end")
    data class TurnEnd(val outcome: Outcome, val numTurns: Int, val costUsd: Double, val usage: Usage) : SessionEvent {
        @Serializable
        enum class Outcome { @SerialName("success") Success, @SerialName("error") Error, @SerialName("interrupted") Interrupted }
    }

    @Serializable @SerialName("runtime_error")
    data class RuntimeError(val message: String) : SessionEvent
}

/**
 * Autor de un `user_message` que no es tuyo (`MessageFrom` en hub/src/protocol/turn-origin.ts):
 * `agent` (otra sesión) o `potion` (aviso del hub, con su `topic`). Todo texto para que un `kind`
 * o `topic` nuevo de un hub más moderno no rompa la decodificación.
 */
@Serializable
data class MessageFrom(val kind: String, val sessionId: String? = null, val personaId: String? = null, val topic: String? = null) {
    val isAgent: Boolean get() = kind == "agent"
}

/** `session.event`: un evento con su posición en el log global (`seq`), o `null` si es efímero. */
@Serializable
data class SessionEventEnvelope(
    val seq: Long? = null,
    val sessionId: String,
    val ts: Long,
    val event: SessionEvent,
)
