package dev.potion.shared

import dev.potion.shared.client.ConnectionState
import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.shared.protocol.Request
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull

/** HubApi falso: cada tipo de petición responde con lo que el test ponga en [answers]. */
internal class FakeApi : HubApi {
    override val connection = MutableStateFlow<ConnectionState>(ConnectionState.Connected("test"))
    override val messages = MutableSharedFlow<HubMessage>(extraBufferCapacity = 64)
    val answers = mutableMapOf<String, CompletableDeferred<JsonElement>>()
    val calls = mutableListOf<String>()
    val payloads = mutableListOf<Any?>()
    /** Si está puesto, responde por llamada (p. ej. páginas distintas según `afterSeq`); si no, [answers]. */
    var responder: ((type: String, payload: Any?) -> JsonElement)? = null

    override suspend fun <P, R> call(request: Request<P, R>, payload: P): R {
        calls += request.type
        payloads += payload
        val json = responder?.invoke(request.type, payload)
            ?: answers.getOrPut(request.type) { CompletableDeferred(JsonNull) }.await()
        return ProtocolJson.decodeFromJsonElement(request.result, json)
    }
}

