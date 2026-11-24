package dev.potion.shared.protocol

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Programación de una rutina (el discriminador `kind` coincide con `ProtocolJson`). */
@Serializable
sealed interface RoutineSchedule {
    @Serializable @SerialName("daily") data class Daily(val hour: Int, val minute: Int) : RoutineSchedule
    @Serializable @SerialName("weekly") data class Weekly(val dayOfWeek: Int, val hour: Int, val minute: Int) : RoutineSchedule
    @Serializable @SerialName("interval") data class Interval(val everyMinutes: Int) : RoutineSchedule
}

@Serializable
enum class RoutineRunStatus {
    @SerialName("running") Running,
    @SerialName("success") Success,
    @SerialName("error") Error,
    @SerialName("interrupted") Interrupted,
}

@Serializable
enum class RoutineTrigger {
    @SerialName("schedule") Schedule,
    @SerialName("manual") Manual,
}

@Serializable data class RoutineRun(
    val id: String,
    val routineId: String,
    val sessionId: String? = null,
    val trigger: RoutineTrigger,
    val status: RoutineRunStatus,
    val startedAt: Long,
    val endedAt: Long? = null,
    val summary: String? = null,
    val error: String? = null,
)

@Serializable data class Routine(
    val id: String,
    val name: String,
    val personaId: String,
    val projectDir: String? = null,
    val prompt: String,
    val schedule: RoutineSchedule,
    val enabled: Boolean,
    val lastRunAt: Long? = null,
    val nextRunAt: Long? = null,
    val lastStatus: RoutineRunStatus? = null,
    val createdAt: Long,
    val updatedAt: Long,
)

@Serializable data class RoutineDraft(
    val id: String? = null,
    val name: String,
    val personaId: String,
    val projectDir: String? = null,
    val prompt: String,
    val schedule: RoutineSchedule,
    val enabled: Boolean = true,
)

@Serializable data class RoutinesListPayload(val personaId: String? = null)
@Serializable data class RoutineSavePayload(val routine: RoutineDraft)
@Serializable data class RoutineIdPayload(val routineId: String)
@Serializable data class RoutineRunsPayload(val routineId: String, val limit: Int = 20)
@Serializable data class RoutineDeletedPayload(val routineId: String)
