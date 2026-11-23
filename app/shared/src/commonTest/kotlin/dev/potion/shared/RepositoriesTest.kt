package dev.potion.shared

import dev.potion.shared.client.ConnectionState
import dev.potion.shared.client.HubApi
import dev.potion.shared.data.PermissionRepository
import dev.potion.shared.data.TranscriptRepository
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.PermissionDecision
import dev.potion.shared.protocol.PermissionRequest
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.shared.protocol.Request
import dev.potion.shared.protocol.SessionEvent
import dev.potion.shared.protocol.SessionEventEnvelope
import dev.potion.shared.transcript.TranscriptItem
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlin.test.Test
import kotlin.test.assertEquals

/** HubApi falso: cada tipo de petición responde con lo que el test ponga en [answers]. */
private class FakeApi : HubApi {
    override val connection = MutableStateFlow<ConnectionState>(ConnectionState.Connected("test"))
    override val messages = MutableSharedFlow<HubMessage>(extraBufferCapacity = 64)
    val answers = mutableMapOf<String, CompletableDeferred<JsonElement>>()
    val calls = mutableListOf<String>()

    override suspend fun <P, R> call(request: Request<P, R>, payload: P): R {
        calls += request.type
        val json = answers.getOrPut(request.type) { CompletableDeferred(JsonNull) }.await()
        return ProtocolJson.decodeFromJsonElement(request.result, json)
    }
}

class RepositoriesTest {
    private fun user(seq: Long, text: String) =
        SessionEventEnvelope(seq, "s1", seq, SessionEvent.UserMessage(text, SessionEvent.UserMessage.Mode.Steer))

    @Test fun unEventoQueLlegaMientrasCargaElHistorialNoSePierdeNiTapaElHistorial() = runTest {
        val api = FakeApi()
        val history = CompletableDeferred<JsonElement>()
        api.answers["session.history"] = history
        val repo = TranscriptRepository(api, backgroundScope)

        var flow: kotlinx.coroutines.flow.StateFlow<dev.potion.shared.transcript.Transcript>? = null
        backgroundScope.launch { flow = repo.open("s1") }
        runCurrent()
        api.messages.emit(HubMessage.Event(user(3, "en directo")))
        runCurrent()
        history.complete(ProtocolJson.encodeToJsonElement(ListSerializer(SessionEventEnvelope.serializer()), listOf(user(1, "uno"), user(2, "dos"), user(3, "en directo"))))
        runCurrent()

        val texts = flow!!.value.items.map { (it as TranscriptItem.User).text }
        assertEquals(listOf("uno", "dos", "en directo"), texts)
    }

    @Test fun losPermisosSeVacianAlReconectarYSeQuitanAlResponder() = runTest {
        val api = FakeApi()
        val repo = PermissionRepository(api, backgroundScope)
        val req = PermissionRequest("r1", "s1", "kai", "Bash", inputSummary = "Bash · ls", canRemember = true, createdAt = 1)
        api.messages.emit(HubMessage.PermissionRequested(req))
        api.messages.emit(HubMessage.PermissionRequested(req.copy(requestId = "r2")))
        runCurrent()
        assertEquals(listOf("r1", "r2"), repo.pending.value.map { it.requestId })

        repo.respond("r1", PermissionDecision.Allow)
        assertEquals(listOf("r2"), repo.pending.value.map { it.requestId })

        api.messages.emit(HubMessage.Welcome("0.3.0", 10, null))
        runCurrent()
        assertEquals(emptyList(), repo.pending.value)
    }

    @Test fun configurarEnviaTodosLosAjustesConElEsfuerzoNuloExplicito() {
        val p = dev.potion.shared.protocol.sessionConfigurePayload(
            "s1",
            dev.potion.shared.protocol.SessionSettings("opus", null, dev.potion.shared.protocol.PermissionMode.Auto),
        )
        assertEquals("""{"sessionId":"s1","model":"opus","effort":null,"permissionMode":"auto"}""", p.toString())
    }

    @Test fun elTableroSeActualizaConBoardChangedYPideElEnlaceAlHubDelEmparejamiento() = runTest {
        val api = FakeApi()
        val card = dev.potion.shared.protocol.Card(
            "c1", "/p", "Login", "", status = dev.potion.shared.protocol.CardStatus.Review, assignees = emptyList(),
            evidence = emptyList(), verdicts = emptyList(), comments = emptyList(), createdAt = 1, updatedAt = 1,
        )
        api.answers["board.get"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(ListSerializer(dev.potion.shared.protocol.Card.serializer()), listOf(card)))
        val board = dev.potion.shared.data.BoardRepository(api, backgroundScope)
        runCurrent()
        assertEquals(listOf("c1"), board.cards.value.map { it.id })

        api.messages.emit(HubMessage.BoardChanged(card.copy(status = dev.potion.shared.protocol.CardStatus.InProgress)))
        api.messages.emit(HubMessage.BoardChanged(card.copy(id = "c2")))
        runCurrent()
        assertEquals(listOf("c1" to "InProgress", "c2" to "Review"), board.cards.value.map { it.id to it.status.name })

        api.answers["evidence.link"] = CompletableDeferred(kotlinx.serialization.json.Json.parseToJsonElement("""{"path":"/evidence?card=c1&sig=x","expiresAt":9}"""))
        val fetched = mutableListOf<String>()
        val evidence = dev.potion.shared.data.EvidenceRepository(api, { url -> fetched += url; byteArrayOf(1) }) { "ws://100.64.0.2:7317/ws" }
        evidence.bytes("c1", "e1")
        assertEquals(listOf("http://100.64.0.2:7317/evidence?card=c1&sig=x"), fetched)
    }

    @Test fun laBaseHttpSaleDeLaUrlDelWebSocket() {
        assertEquals("http://h:7317", dev.potion.shared.transport.httpBaseOf("ws://h:7317/ws"))
        assertEquals("https://hub.example", dev.potion.shared.transport.httpBaseOf("wss://hub.example/ws"))
        assertEquals("http://h:1", dev.potion.shared.transport.httpBaseOf("ws://h:1"))
    }
}
