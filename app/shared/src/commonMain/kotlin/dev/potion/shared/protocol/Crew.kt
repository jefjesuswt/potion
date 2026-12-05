package dev.potion.shared.protocol

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Plan y subagentes de una sesión (`hub/src/protocol/crew.ts`, decisión 0049). */
@Serializable
enum class CrewPhase {
    @SerialName("plan") Plan,
    @SerialName("design") Design,
    @SerialName("delegate") Delegate,
    @SerialName("review") Review,
    @SerialName("close") Close,
}

/** Una tarea del plan; [after] son los números (desde 1) de las tareas de las que depende. */
@Serializable data class CrewTask(val title: String, val after: List<Int> = emptyList())

/** Lo que informa el agente principal con la herramienta `progress`. */
@Serializable data class CrewPlan(
    val title: String,
    val phase: CrewPhase,
    val total: Int,
    val done: Int,
    val finished: Boolean,
    val tasks: List<CrewTask>,
    val updatedAt: Long,
)

@Serializable
enum class CrewAgentStatus {
    @SerialName("running") Running,
    @SerialName("done") Done,
    @SerialName("failed") Failed,
    @SerialName("stopped") Stopped,
}

/** Un subagente (herramienta `Agent` del SDK). Los `step*` los informa él mismo con la herramienta `step`. */
@Serializable data class CrewAgent(
    val id: String,
    val toolUseId: String? = null,
    val type: String,
    val description: String,
    val status: CrewAgentStatus,
    val model: String? = null,
    val depth: Int = 1,
    /** Contexto de su última petición al modelo (entrada + caché). */
    val contextTokens: Long = 0,
    val tokens: Long = 0,
    val toolUses: Int = 0,
    val durationMs: Long = 0,
    val lastTool: String? = null,
    val summary: String? = null,
    val stepDone: Int? = null,
    val stepTotal: Int? = null,
    val stepNote: String? = null,
    val startedAt: Long,
    val endedAt: Long? = null,
)

/** Respuesta de la petición y payload del aviso `session.crew`: la lista entera cada vez. */
@Serializable data class SessionCrew(val sessionId: String, val plan: CrewPlan? = null, val agents: List<CrewAgent> = emptyList())
