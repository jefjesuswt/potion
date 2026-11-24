package dev.potion.shared.protocol

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Espejo de hub/src/protocol/terminal.ts: shells del equipo del hub y tareas en segundo plano (0032). */
@Serializable data class TerminalInfo(val terminalId: String, val shell: String, val backlog: String)

@Serializable data class TerminalOpenPayload(val cols: Int, val rows: Int, val terminalId: String? = null)
@Serializable data class TerminalInputPayload(val terminalId: String, val data: String)
@Serializable data class TerminalResizePayload(val terminalId: String, val cols: Int, val rows: Int)
@Serializable data class TerminalIdPayload(val terminalId: String)

@Serializable
enum class TaskStatus {
    @SerialName("running") Running,
    @SerialName("completed") Completed,
    @SerialName("failed") Failed,
    @SerialName("stopped") Stopped,
}

/** Un comando que un agente dejó corriendo en segundo plano. */
@Serializable data class BackgroundTask(
    val sessionId: String,
    val taskId: String,
    val description: String,
    val status: TaskStatus,
    val startedAt: Long,
    val endedAt: Long? = null,
)

@Serializable data class TaskOutputPayload(val sessionId: String, val taskId: String)
@Serializable data class TaskOutput(val output: String, val truncated: Boolean)
