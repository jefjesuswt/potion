package dev.potion.shared

import dev.potion.shared.data.CrewRepository
import dev.potion.shared.protocol.CrewAgent
import dev.potion.shared.protocol.CrewAgentStatus
import dev.potion.shared.protocol.CrewPhase
import dev.potion.shared.protocol.CrewPlan
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.shared.protocol.SessionCrew
import dev.potion.shared.protocol.SessionIdPayload
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class CrewRepositoryTest {
    private val plan = CrewPlan("Dark mode", CrewPhase.Delegate, 5, 2, false, emptyList(), 1L)
    private val agent = CrewAgent("t1", type = "general-purpose", description = "Write theme tests", status = CrewAgentStatus.Running, startedAt = 1L)

    @Test fun pideAlAbrirYSeActualizaConElAviso() = runTest {
        val api = FakeApi()
        val crew = SessionCrew("s-1", plan, emptyList())
        api.answers["session.crew"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(SessionCrew.serializer(), crew))
        val repo = CrewRepository(api, backgroundScope)
        runCurrent()
        assertNull(repo.of("s-1").first())

        assertEquals(crew, repo.refresh("s-1"))
        assertEquals(SessionIdPayload("s-1"), api.payloads.last())
        assertEquals(crew, repo.of("s-1").first())

        val live = crew.copy(plan = plan.copy(done = 3), agents = listOf(agent))
        api.messages.emit(HubMessage.SessionCrew(live))
        runCurrent()
        assertEquals(live, repo.crews.value["s-1"])
        // El aviso de otra sesión no toca esta.
        api.messages.emit(HubMessage.SessionCrew(SessionCrew("s-2", null, listOf(agent))))
        runCurrent()
        assertEquals(live, repo.crews.value["s-1"])
        assertEquals(setOf("s-1", "s-2"), repo.crews.value.keys)
    }
}
