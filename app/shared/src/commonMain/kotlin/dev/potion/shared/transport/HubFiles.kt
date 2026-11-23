package dev.potion.shared.transport

import io.ktor.client.HttpClient
import io.ktor.client.request.get
import io.ktor.client.statement.bodyAsBytes
import io.ktor.http.isSuccess

/** Descarga de archivos servidos por el hub (la evidencia). Borde de transporte: en los tests, uno falso. */
fun interface HubFiles {
    suspend fun fetch(url: String): ByteArray
}

class KtorHubFiles(private val client: HttpClient = potionHttp) : HubFiles {
    override suspend fun fetch(url: String): ByteArray {
        val res = client.get(url)
        if (!res.status.isSuccess()) error("The hub answered ${res.status.value} for that file.")
        return res.bodyAsBytes()
    }
}

/** Base HTTP del hub a partir de la URL del WebSocket: `ws://h:p/ws` → `http://h:p`. */
fun httpBaseOf(wsUrl: String): String {
    val http = when {
        wsUrl.startsWith("wss://") -> "https://" + wsUrl.removePrefix("wss://")
        wsUrl.startsWith("ws://") -> "http://" + wsUrl.removePrefix("ws://")
        else -> wsUrl
    }
    val start = http.indexOf("://").let { if (it < 0) 0 else it + 3 }
    val slash = http.indexOf('/', start)
    return if (slash < 0) http else http.substring(0, slash)
}
