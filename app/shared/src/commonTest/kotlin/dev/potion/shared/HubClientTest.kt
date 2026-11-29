package dev.potion.shared

import dev.potion.shared.client.ConnectionState
import dev.potion.shared.client.HubClient
import dev.potion.shared.client.HubEndpoint
import dev.potion.shared.client.HubError
import dev.potion.shared.client.HubUnavailable
import dev.potion.shared.client.InMemorySeqStore
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.Requests
import dev.potion.shared.protocol.SessionStopPayload
import dev.potion.shared.protocol.SessionsListPayload
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertIs
import kotlin.test.assertNull

class HubClientTest {
    private val endpoint = MutableStateFlow<HubEndpoint?>(HubEndpoint("ws://hub/ws", "secreto"))

    private fun TestScope.client(socket: FakeHubSocket, seq: Long? = null, scope: CoroutineScope = backgroundScope) =
        HubClient(socket, endpoint, InMemorySeqStore(seq), scope).also { it.start(); runCurrent() }

    @Test fun haceHelloConElTokenYElUltimoSeqAntesDeNada() = runTest {
        val socket = FakeHubSocket()
        val c = client(socket, seq = 41)
        assertEquals(ConnectionState.Connected("0.3.0"), c.connection.value)
        val hello = socket.connections.single().sent.first()
        assertEquals("hello", hello["type"]!!.jsonPrimitive.content)
        assertEquals("secreto", hello["payload"]!!.let { (it as kotlinx.serialization.json.JsonObject)["token"]!!.jsonPrimitive.content })
        assertEquals("41", (hello["payload"] as kotlinx.serialization.json.JsonObject)["lastSeq"]!!.jsonPrimitive.content)
    }

    @Test fun cadaPeticionRecibeSuRespuestaYLosErroresLlevanElCodigo() = runTest {
        val socket = FakeHubSocket { type, id, _ ->
            when (type) {
                "hello" -> ack(id)
                "sessions.list" -> ack(id, """[{"id":"s1","personaId":"ada","projectDir":"/p","title":"t","state":"idle","parentSessionId":null,"createdAt":1,"updatedAt":2}]""")
                else -> error(id, "not_found")
            }
        }
        val c = client(socket)
        assertEquals("s1", c.call(Requests.SessionsList, SessionsListPayload()).single().id)
        val e = assertFailsWith<HubError> { c.call(Requests.SessionStop, SessionStopPayload("nada")) }
        assertEquals("not_found", e.code)
    }

    @Test fun unTokenRechazadoNoSeReintenta() = runTest {
        val socket = FakeHubSocket { _, id, _ -> error(id, "unauthorized") }
        val c = client(socket)
        assertEquals(ConnectionState.Unauthorized, c.connection.value)
        advanceTimeBy(120_000)
        assertEquals(1, socket.connections.size)
    }

    @Test fun alCaerseFallaLaPeticionEnVueloYReconectaPidiendoLoQueFalta() = runTest {
        var silent = false
        val socket = FakeHubSocket { type, id, _ -> if (type == "hello") ack(id) else if (!silent) ack(id) }
        val c = client(socket)
        val first = socket.connections.single()
        val event = async(start = CoroutineStart.UNDISPATCHED) { c.messages.first { it is HubMessage.Event } }
        first.push("""{"type":"session.event","ts":1,"payload":{"seq":77,"sessionId":"s1","ts":1,"event":{"kind":"runtime_error","message":"x"}}}""")
        runCurrent()
        assertIs<HubMessage.Event>(event.await())

        silent = true
        val call = async { runCatching { c.call(Requests.SessionStop, SessionStopPayload("s1")) } }
        runCurrent()
        first.drop()
        runCurrent()
        assertIs<HubUnavailable>(call.await().exceptionOrNull())
        assertIs<ConnectionState.Disconnected>(c.connection.value)

        advanceTimeBy(1_001)
        runCurrent()
        assertEquals(2, socket.connections.size)
        val hello = socket.connections[1].sent.first()["payload"] as kotlinx.serialization.json.JsonObject
        assertEquals("77", hello["lastSeq"]!!.jsonPrimitive.content)
        assertIs<ConnectionState.Connected>(c.connection.value)
    }

    @Test fun sinHubEmparejadoNoConecta() = runTest {
        endpoint.value = null
        val socket = FakeHubSocket()
        val c = client(socket)
        assertEquals(ConnectionState.NotPaired, c.connection.value)
        assertNull(socket.connections.firstOrNull())
        assertFailsWith<HubUnavailable> { c.call(Requests.PersonasList, Requests.NoPayload) }
    }

    @Test fun reintentarAhoraNoEsperaAlSiguienteIntento() = runTest {
        val socket = FakeHubSocket()
        val c = client(socket)
        socket.connections.single().drop()
        runCurrent()
        assertIs<ConnectionState.Disconnected>(c.connection.value)
        c.retryNow()
        runCurrent()
        assertEquals(2, socket.connections.size)
        assertIs<ConnectionState.Connected>(c.connection.value)
    }

    @Test fun welcomeConPotionVersionYChangesConWorktree() = runTest {
        val socket = FakeHubSocket { type, id, _ ->
            when (type) {
                "hello" -> {
                    push("""{"type":"welcome","ts":1,"payload":{"hubVersion":"0.26.0","potionVersion":"0.1.0","lastSeq":0,"quota":null}}""")
                    ack(id)
                }
                "session.changes" -> ack(id, """{"projectDir":"/p/wt","isGit":true,"branch":"potion/c1","worktree":true,"files":[]}""")
                else -> ack(id)
            }
        }
        val c = client(socket)
        assertEquals(ConnectionState.Connected("0.26.0", "0.1.0"), c.connection.value)
        val changes = c.call(Requests.SessionChanges, dev.potion.shared.protocol.SessionIdPayload("s1"))
        assertEquals("potion/c1", changes.branch)
        assertEquals(true, changes.worktree)
    }
}
