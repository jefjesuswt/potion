package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.Requests
import dev.potion.shared.protocol.Routine
import dev.potion.shared.protocol.RoutineDraft
import dev.potion.shared.protocol.RoutineIdPayload
import dev.potion.shared.protocol.RoutineRun
import dev.potion.shared.protocol.RoutineRunsPayload
import dev.potion.shared.protocol.RoutineSavePayload
import dev.potion.shared.protocol.RoutinesListPayload
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/** Rutinas programadas por persona; sincronizadas en vivo con `routine.changed` y `routine.deleted`. */
class RoutineRepository(private val api: HubApi, scope: CoroutineScope) {
    private val _routines = MutableStateFlow<List<Routine>>(emptyList())
    val routines: StateFlow<List<Routine>> = _routines.asStateFlow()

    init {
        scope.onMessage(api) { msg ->
            when (msg) {
                is HubMessage.RoutineChanged -> upsert(msg.routine)
                is HubMessage.RoutineDeleted -> _routines.update { list -> list.filterNot { it.id == msg.routineId } }
                else -> Unit
            }
        }
        scope.onEachConnect(api) { refresh() }
    }

    suspend fun refresh(personaId: String? = null): List<Routine> =
        api.call(Requests.RoutinesList, RoutinesListPayload(personaId)).also { if (personaId == null) _routines.value = it }

    suspend fun save(draft: RoutineDraft): Routine =
        api.call(Requests.RoutineSave, RoutineSavePayload(draft)).also { upsert(it) }

    suspend fun delete(routineId: String) {
        api.call(Requests.RoutineDelete, RoutineIdPayload(routineId))
        _routines.update { list -> list.filterNot { it.id == routineId } }
    }

    suspend fun runNow(routineId: String): RoutineRun =
        api.call(Requests.RoutineRunNow, RoutineIdPayload(routineId))

    suspend fun runs(routineId: String, limit: Int = 20): List<RoutineRun> =
        api.call(Requests.RoutineRuns, RoutineRunsPayload(routineId, limit))

    private fun upsert(r: Routine) = _routines.update { list ->
        if (list.any { it.id == r.id }) list.map { if (it.id == r.id) r else it } else listOf(r) + list
    }
}
