package dev.potion.shared

import dev.potion.shared.data.RoutineRepository
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.shared.protocol.Routine
import dev.potion.shared.protocol.RoutineDraft
import dev.potion.shared.protocol.RoutineIdPayload
import dev.potion.shared.protocol.RoutineRun
import dev.potion.shared.protocol.RoutineRunStatus
import dev.potion.shared.protocol.RoutineSchedule
import dev.potion.shared.protocol.RoutineTrigger
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonNull
import kotlin.test.Test
import kotlin.test.assertEquals

class RoutineRepositoryTest {
    private val sample = Routine(
        id = "rt-1",
        name = "Chequeo diario",
        personaId = "ada",
        projectDir = "/repo",
        prompt = "Revisa el tablero.",
        schedule = RoutineSchedule.Daily(9, 0),
        enabled = true,
        nextRunAt = 2000L,
        createdAt = 1000L,
        updatedAt = 1000L,
    )
    private val sampleRun = RoutineRun(
        id = "run-1",
        routineId = "rt-1",
        sessionId = "s-1",
        trigger = RoutineTrigger.Manual,
        status = RoutineRunStatus.Running,
        startedAt = 1500L,
    )

    @Test fun crudYEmitidosEnVivo() = runTest {
        val api = FakeApi()
        api.answers["routines.list"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(ListSerializer(Routine.serializer()), emptyList()))
        api.answers["routine.save"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(Routine.serializer(), sample))
        api.answers["routine.run"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(RoutineRun.serializer(), sampleRun))
        api.answers["routine.runs"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(ListSerializer(RoutineRun.serializer()), listOf(sampleRun)))
        api.answers["routine.delete"] = CompletableDeferred(JsonNull)

        val repo = RoutineRepository(api, backgroundScope)
        runCurrent()
        assertEquals(emptyList(), repo.routines.value)

        val saved = repo.save(RoutineDraft(name = "Chequeo diario", personaId = "ada", projectDir = "/repo", prompt = "Revisa el tablero.", schedule = RoutineSchedule.Daily(9, 0)))
        assertEquals(sample, saved)
        assertEquals(listOf(sample), repo.routines.value)

        assertEquals(sampleRun, repo.runNow("rt-1"))
        assertEquals(listOf(sampleRun), repo.runs("rt-1"))

        val updated = sample.copy(lastStatus = RoutineRunStatus.Success, updatedAt = 3000L)
        api.messages.emit(HubMessage.RoutineChanged(updated))
        runCurrent()
        assertEquals(listOf(updated), repo.routines.value)

        repo.delete("rt-1")
        assertEquals(RoutineIdPayload("rt-1"), api.payloads.last())
        assertEquals(emptyList(), repo.routines.value)

        api.messages.emit(HubMessage.RoutineChanged(sample))
        runCurrent()
        api.messages.emit(HubMessage.RoutineDeleted("rt-1"))
        runCurrent()
        assertEquals(emptyList(), repo.routines.value)
    }
}
