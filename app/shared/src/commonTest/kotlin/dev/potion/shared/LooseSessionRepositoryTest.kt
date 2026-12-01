package dev.potion.shared

import dev.potion.shared.data.LooseSessionRepository
import dev.potion.shared.protocol.LooseContinueMode
import dev.potion.shared.protocol.LooseContinuePayload
import dev.potion.shared.protocol.LooseHistory
import dev.potion.shared.protocol.LooseHistoryMessage
import dev.potion.shared.protocol.LooseHistoryPayload
import dev.potion.shared.protocol.LooseListPayload
import dev.potion.shared.protocol.LooseMessageRole
import dev.potion.shared.protocol.LooseRuntime
import dev.potion.shared.protocol.LooseRuntimeInfo
import dev.potion.shared.protocol.LooseSession
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.shared.protocol.SessionKind
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.builtins.ListSerializer
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class LooseSessionRepositoryTest {
    @Test fun runtimesListaHistorialYContinuarViajanConElContratoDelHub() = runTest {
        val api = FakeApi()
        val runtimes = listOf(
            LooseRuntimeInfo(LooseRuntime.Claude, "Claude Code", canFork = true, searched = listOf("/home/u/.claude/projects")),
            LooseRuntimeInfo(LooseRuntime.Agy, "Antigravity", canFork = false, searched = listOf("/home/u/.gemini/conversation_summaries.db")),
        )
        val sessions = listOf(
            LooseSession(LooseRuntime.Claude, "cc-1", "Fix OAuth", "/code/potion", "main", updatedAt = 200L, createdAt = 100L, canFork = true),
        )
        val history = LooseHistory(
            messages = listOf(LooseHistoryMessage(LooseMessageRole.User, "Hello", 100L)),
            partial = true,
        )
        val continued = SessionSummary(
            id = "s-copy-1",
            personaId = "loose-claude",
            projectDir = "/code/potion",
            title = "Copy of Fix OAuth",
            state = SessionState.Idle,
            createdAt = 300L,
            updatedAt = 300L,
            kind = SessionKind.Loose,
            runtime = "claude",
        )
        api.answers["loose.runtimes"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(ListSerializer(LooseRuntimeInfo.serializer()), runtimes))
        api.answers["loose.list"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(ListSerializer(LooseSession.serializer()), sessions))
        api.answers["loose.history"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(LooseHistory.serializer(), history))
        api.answers["loose.continue"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(SessionSummary.serializer(), continued))

        val repo = LooseSessionRepository(api)
        assertEquals(runtimes, repo.runtimes())
        assertEquals(sessions, repo.list(LooseRuntime.Claude, limit = 20))
        assertEquals(history, repo.history(LooseRuntime.Claude, "cc-1", limit = 50, offset = 0))
        val created = repo.continueSession(LooseRuntime.Claude, "cc-1", LooseContinueMode.Fork, text = "  ")

        assertEquals(listOf("loose.runtimes", "loose.list", "loose.history", "loose.continue"), api.calls)
        assertEquals(LooseListPayload(LooseRuntime.Claude, 20), api.payloads[1])
        assertEquals(LooseHistoryPayload(LooseRuntime.Claude, "cc-1", 50, 0), api.payloads[2])
        assertEquals(LooseContinuePayload(LooseRuntime.Claude, "cc-1", LooseContinueMode.Fork, null), api.payloads[3])
        assertTrue(created.isLoose)
        assertEquals("claude", created.effectiveRuntime)
        assertEquals("Copy of Fix OAuth", created.title)
    }
}
