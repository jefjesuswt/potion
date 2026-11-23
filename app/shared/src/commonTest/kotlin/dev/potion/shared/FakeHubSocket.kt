package dev.potion.shared

import dev.potion.shared.transport.HubSocket
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** Hub falso en memoria: cada conexión guarda lo que la app envía y responde con [respond]. */
class FakeHubSocket(
    private val respond: suspend FakeConnection.(type: String, id: String, payload: JsonObject) -> Unit = { type, id, _ ->
        if (type == "hello") {
            push("""{"type":"welcome","ts":1,"payload":{"hubVersion":"0.3.0","lastSeq":0,"quota":null}}""")
        }
        ack(id)
    },
) : HubSocket {
    val connections = mutableListOf<FakeConnection>()

    override suspend fun connect(url: String): HubSocket.Connection = FakeConnection(respond).also { connections += it }

    class FakeConnection(private val respond: suspend FakeConnection.(String, String, JsonObject) -> Unit) : HubSocket.Connection {
        private val inbox = Channel<String>(Channel.UNLIMITED)
        val sent = mutableListOf<JsonObject>()
        override val incoming: Flow<String> = inbox.receiveAsFlow()

        override suspend fun send(text: String) {
            val env = Json.parseToJsonElement(text).jsonObject
            sent += env
            respond(env["type"]!!.jsonPrimitive.content, env["id"]!!.jsonPrimitive.content, env["payload"]!!.jsonObject)
        }

        override suspend fun close() { inbox.close() }

        fun push(json: String) { inbox.trySend(json) }
        fun ack(id: String, result: String = "null") = push("""{"type":"ack","ts":1,"payload":{"replyTo":"$id","result":$result}}""")
        fun error(id: String, code: String) = push("""{"type":"error","ts":1,"payload":{"replyTo":"$id","code":"$code","message":"$code"}}""")
        /** El hub corta la conexión. */
        fun drop() { inbox.close() }
    }
}
