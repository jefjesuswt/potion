package dev.potion.ui

import dev.potion.shared.client.ConnectionState
import dev.potion.shared.client.HubApi
import dev.potion.shared.data.LooseSessionRepository
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.LooseHistory
import dev.potion.shared.protocol.LooseHistoryMessage
import dev.potion.shared.protocol.LooseMessageRole
import dev.potion.shared.protocol.LooseRuntime
import dev.potion.shared.protocol.LooseRuntimeInfo
import dev.potion.shared.protocol.LooseSession
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.Request
import dev.potion.shared.protocol.SessionKind
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.transcript.TranscriptItem
import dev.potion.ui.chat.sessionLabel
import dev.potion.ui.sessions.LooseReadEntry
import dev.potion.ui.sessions.LooseSessionsStore
import dev.potion.ui.sessions.filterLoosePotionSessions
import dev.potion.ui.sessions.looseHistoryEntries
import dev.potion.ui.sessions.runtimeDisplayName
import dev.potion.ui.sessions.searchedPathsText
import dev.potion.ui.sessions.shortFolder
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

private class FakeLooseApi : HubApi {
    override val connection = MutableStateFlow<ConnectionState>(ConnectionState.Connected("test"))
    override val messages = MutableSharedFlow<HubMessage>(extraBufferCapacity = 16)
    var runtimesResult: () -> List<LooseRuntimeInfo> = { emptyList() }
    var listDeferred: CompletableDeferred<List<LooseSession>> = CompletableDeferred(emptyList())

    @Suppress("UNCHECKED_CAST")
    override suspend fun <P, R> call(request: Request<P, R>, payload: P): R = when (request.type) {
        "loose.runtimes" -> runtimesResult()
        "loose.list" -> listDeferred.await()
        else -> error("unexpected ${request.type}")
    } as R
}

class LooseSessionsModelTest {
    private val rtClaude = LooseRuntimeInfo(LooseRuntime.Claude, "Claude Code", true, listOf("/home/u/.claude/projects"))
    private val rtOpencode = LooseRuntimeInfo(LooseRuntime.Opencode, "opencode", true, listOf("/code/a", "/code/b"))
    private val rtAgy = LooseRuntimeInfo(LooseRuntime.Agy, "Antigravity", false, listOf("/home/u/.gemini/conversation_summaries.db"))

    @Test fun storeCargaRuntimesAntesQueLaListaLentaYFiltraPorRuntime() {
        val api = FakeLooseApi()
        api.runtimesResult = { listOf(rtClaude, rtOpencode) }
        api.listDeferred = CompletableDeferred()
        val store = LooseSessionsStore(LooseSessionRepository(api), CoroutineScope(Dispatchers.Unconfined))

        store.reload()
        // Runtimes ya disponibles mientras `loose.list` (opencode) sigue cargando sin bloquear.
        assertTrue(store.state.value.loading)
        assertEquals(listOf(rtClaude, rtOpencode), store.state.value.runtimes)

        val s1 = LooseSession(LooseRuntime.Claude, "c1", "Fix OAuth", "/code/potion", updatedAt = 20L, canFork = true)
        val s2 = LooseSession(LooseRuntime.Opencode, "o1", "SQLite query", "/code/kitto", updatedAt = 10L, canFork = true)
        api.listDeferred.complete(listOf(s1, s2))

        assertFalse(store.state.value.loading)
        assertEquals(listOf("c1", "o1"), store.state.value.visibleSessions.map { it.id })

        store.selectFilter(LooseRuntime.Opencode)
        assertEquals(listOf("o1"), store.state.value.visibleSessions.map { it.id })

        // Volver a pulsar el mismo filtro vuelve a mostrar todos.
        store.selectFilter(LooseRuntime.Opencode)
        assertEquals(listOf("c1", "o1"), store.state.value.visibleSessions.map { it.id })
    }

    @Test fun utilidadesDeSesionesSueltasConservanCopyOfYFiltranSinPersona() {
        val personas = listOf(PersonaSummary("ada", "Ada", "coordinador", "opus"))
        val personaSession = SessionSummary("s-ada", "ada", "/code/potion", "Ada · Plan", SessionState.Idle, createdAt = 1, updatedAt = 1)
        val looseSession = SessionSummary(
            "s-loose", "loose-claude", "/code/potion", "Copy of Auth · Timeout", SessionState.Idle,
            createdAt = 2, updatedAt = 2, kind = SessionKind.Loose, runtime = "claude",
        )
        assertEquals("Copy of Auth · Timeout", sessionLabel(looseSession))
        assertEquals("Plan", sessionLabel(personaSession))
        val newLoose = looseSession.copy(title = "Claude Code · Hola desde el móvil")
        assertEquals("Hola desde el móvil", sessionLabel(newLoose))
        assertEquals("potion", shortFolder("/code/potion"))
        assertEquals("No environment", shortFolder("/home/u/.potion/chats"))
        assertEquals("Claude Code", runtimeDisplayName("claude"))
        assertEquals("opencode", runtimeDisplayName("opencode"))
        assertEquals("Antigravity", runtimeDisplayName("agy"))

        assertEquals(listOf("s-loose"), filterLoosePotionSessions(listOf(personaSession, looseSession), personas, "").map { it.id })
        assertEquals(listOf("s-loose"), filterLoosePotionSessions(listOf(personaSession, looseSession), personas, "claude").map { it.id })
        assertEquals(emptyList(), filterLoosePotionSessions(listOf(personaSession, looseSession), personas, "opencode"))

        val searched = searchedPathsText(listOf(rtClaude, rtAgy))
        assertTrue(searched!!.contains("Claude Code: /home/u/.claude/projects"))
        assertTrue(searched.contains("Antigravity: /home/u/.gemini/conversation_summaries.db"))

        val entries = looseHistoryEntries(
            LooseHistory(
                listOf(
                    LooseHistoryMessage(LooseMessageRole.User, "hi", 1L),
                    LooseHistoryMessage(LooseMessageRole.Assistant, "hello", 2L),
                    LooseHistoryMessage(LooseMessageRole.System, "notice", 3L),
                ),
            ),
        )
        assertTrue((entries[0] as LooseReadEntry.Chat).item is TranscriptItem.User)
        assertTrue((entries[1] as LooseReadEntry.Chat).item is TranscriptItem.Agent)
        assertEquals("notice", (entries[2] as LooseReadEntry.SystemNote).text)
    }
}
