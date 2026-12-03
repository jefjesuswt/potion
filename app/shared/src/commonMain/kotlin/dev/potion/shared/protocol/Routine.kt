package dev.potion.shared.protocol

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Programación de una rutina (el discriminador `kind` coincide con `ProtocolJson`). */
@Serializable
sealed interface RoutineSchedule {
    @Serializable @SerialName("daily") data class Daily(val hour: Int, val minute: Int) : RoutineSchedule
    @Serializable @SerialName("weekly") data class Weekly(val dayOfWeek: Int, val hour: Int, val minute: Int) : RoutineSchedule
    @Serializable @SerialName("interval") data class Interval(val everyMinutes: Int) : RoutineSchedule
    /** Cron de 5 campos (`0 9 * * 1-5`); lo valida el hub al guardar. */
    @Serializable @SerialName("cron") data class Cron(val expr: String) : RoutineSchedule
    /** Una sola vez, en ese instante (epoch ms). */
    @Serializable @SerialName("once") data class Once(val at: Long) : RoutineSchedule
}

/** Qué puede hacer sin preguntar: leer siempre; editar, la web y esos comandos, si se permiten. */
@Serializable data class RoutineAccess(
    val edits: Boolean = false,
    val web: Boolean = false,
    val commands: List<String> = emptyList(),
)

/** Si le tocó con el hub apagado: correr una vez al volver, o saltarla y anotarla como `missed`. */
@Serializable
enum class RoutineMissedRuns {
    @SerialName("run_once") RunOnce,
    @SerialName("skip") Skip,
}

@Serializable
enum class RoutineNotify {
    @SerialName("always") Always,
    @SerialName("on_failure") OnFailure,
    @SerialName("never") Never,
}

@Serializable
enum class RoutineRunStatus {
    @SerialName("running") Running,
    @SerialName("success") Success,
    @SerialName("error") Error,
    @SerialName("interrupted") Interrupted,
    @SerialName("missed") Missed,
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
    val timezone: String? = null,
    val access: RoutineAccess = RoutineAccess(),
    val missedRuns: RoutineMissedRuns = RoutineMissedRuns.RunOnce,
    val notify: RoutineNotify = RoutineNotify.OnFailure,
    /** Estados de las 10 últimas corridas, la más reciente primero (lo calcula el hub). */
    val recent: List<RoutineRunStatus> = emptyList(),
    val failureStreak: Int = 0,
    val lastSummary: String? = null,
    val lastDurationMs: Long? = null,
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
    val timezone: String? = null,
    val access: RoutineAccess = RoutineAccess(),
    val missedRuns: RoutineMissedRuns = RoutineMissedRuns.RunOnce,
    val notify: RoutineNotify = RoutineNotify.OnFailure,
)

@Serializable data class RoutinesListPayload(val personaId: String? = null)
@Serializable data class RoutineSavePayload(val routine: RoutineDraft)
@Serializable data class RoutineIdPayload(val routineId: String)
@Serializable data class RoutineRunsPayload(val routineId: String, val limit: Int = 20)
@Serializable data class RoutineDeletedPayload(val routineId: String)
