package dev.potion.shared

import dev.potion.shared.data.TranscriptRepository
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.shared.protocol.SessionEvent
import dev.potion.shared.protocol.SessionEventEnvelope
import dev.potion.shared.protocol.SessionHistoryPayload
import dev.potion.shared.transcript.TranscriptItem
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Tarjeta b6920bec: un clarify respondido se quedaba pegado al final del chat en sesiones
 * largas (compactadas o reanudadas). Causa: `load` pedía `session.history` una sola vez con
 * `limit = 1000` y el hub devuelve los 1000 PRIMEROS eventos; el `tool_use` del clarify
 * (posterior al millar) no llegaba nunca y el set huérfano caía al final.
 */
class TranscriptRepositoryTest {
    private val clarifyTs = 5_000L

    /** 1000 mensajes viejos, el `tool_use` del clarify (ts T) y 3 mensajes más nuevos (ts > T). */
    private fun all(): List<SessionEventEnvelope> = buildList {
        for (i in 1..1000) add(SessionEventEnvelope(i.toLong(), "s1", i.toLong(), SessionEvent.UserMessage("viejo $i", SessionEvent.UserMessage.Mode.Steer)))
        add(SessionEventEnvelope(1001, "s1", clarifyTs, SessionEvent.ToolUse("tu-clarify", "mcp__potion__clarify", "clarify · título", null)))
        add(SessionEventEnvelope(1002, "s1", clarifyTs + 1, SessionEvent.ToolResult("tu-clarify", false, "{\"Q1\":{\"opcion\":\"a\"}}", null)))
        for (i in 1003..1005) add(SessionEventEnvelope(i.toLong(), "s1", 9_000L + i, SessionEvent.UserMessage("nuevo $i", SessionEvent.UserMessage.Mode.Steer)))
    }

    private fun fakeHistory(all: List<SessionEventEnvelope>): FakeApi {
        val api = FakeApi()
        api.responder = { type, payload ->
            if (type == "session.history") {
                val p = payload as SessionHistoryPayload
                val page = all.filter { (it.seq ?: 0) > (p.afterSeq ?: 0) }.take(p.limit ?: 1000)
                ProtocolJson.encodeToJsonElement(ListSerializer(SessionEventEnvelope.serializer()), page)
            } else JsonNull
        }
        return api
    }

    @Test fun cargaElHistorialCompletoPorPaginasAunquePaseDeMilEventos() = runTest {
        val api = fakeHistory(all())
        val repo = TranscriptRepository(api, backgroundScope)

        val flow = repo.open("s1")
        runCurrent()

        val historyCalls = api.payloads.filterIsInstance<SessionHistoryPayload>()
        // La primera carga pagina (null, 1000); la recarga al conectar repite la secuencia (dedupe por seq).
        assertTrue(historyCalls.size >= 2)
        assertEquals(listOf(null, 1000L), historyCalls.take(2).map { it.afterSeq })
        assertTrue(historyCalls.all { it.afterSeq == null || it.afterSeq == 1000L })

        val items = flow.value.items
        // El tool_use del clarify está en el tramo cargado: la tarjeta irá en su sitio, no al final.
        val tool = items.filterIsInstance<TranscriptItem.Tool>().single()
        assertEquals("tu-clarify", tool.toolUseId)
        assertEquals(1005, flow.value.lastSeq)
        // El último elemento es el mensaje más reciente, no el clarify (ts T < mensajes nuevos).
        val last = items.last() as TranscriptItem.User
        assertEquals("nuevo 1005", last.text)
        assertTrue(items.indexOf(tool) < items.size - 1)
    }
}
