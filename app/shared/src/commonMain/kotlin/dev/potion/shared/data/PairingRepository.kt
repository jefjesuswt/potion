package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.client.HubEndpoint
import dev.potion.shared.client.normalizeHubUrl
import dev.potion.shared.protocol.Requests
import dev.potion.shared.transport.httpBaseOf
import dev.potion.shared.transport.potionHttp
import io.ktor.client.HttpClient
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.contentType
import io.ktor.http.isSuccess
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject

@Serializable
data class PairingInfo(val wsUrl: String, val pin: String, val expiresAt: Long)

fun interface PairingHttp {
    suspend fun exchangePin(httpBaseUrl: String, pin: String): String
}

class KtorPairingHttp(private val client: HttpClient = potionHttp) : PairingHttp {
    @Serializable private data class PinBody(val pin: String)
    @Serializable private data class TokenResponse(val token: String? = null, val error: String? = null)

    override suspend fun exchangePin(httpBaseUrl: String, pin: String): String {
        val res = client.post("$httpBaseUrl/pair") {
            contentType(ContentType.Application.Json)
            setBody(json.encodeToString(PinBody.serializer(), PinBody(pin)))
        }
        val body = runCatching { json.decodeFromString(TokenResponse.serializer(), res.bodyAsText()) }.getOrNull()
        if (!res.status.isSuccess()) error(body?.error ?: "The hub rejected that PIN (${res.status.value}).")
        return body?.token ?: error("Invalid response from hub.")
    }

    private companion object {
        val json = Json { ignoreUnknownKeys = true }
    }
}

class PairingRepository(private val api: HubApi, private val http: PairingHttp = KtorPairingHttp()) {
    suspend fun info(): PairingInfo = api.call(Requests.PairingInfo, Requests.NoPayload)

    suspend fun exchangePin(wsUrl: String, pin: String): HubEndpoint {
        val normalized = normalizeHubUrl(wsUrl)
        val token = http.exchangePin(httpBaseOf(normalized), pin.filter { !it.isWhitespace() })
        return HubEndpoint(normalized, token)
    }
}
