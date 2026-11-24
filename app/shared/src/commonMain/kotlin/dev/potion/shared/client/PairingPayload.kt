package dev.potion.shared.client

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** Acepta "100.1.2.3:7317", "http://…" o "ws://…/ws" y devuelve siempre la URL del WebSocket. */
fun normalizeHubUrl(input: String): String {
    var u = input.trim().trimEnd('/')
    u = when {
        u.startsWith("http://") -> "ws://" + u.removePrefix("http://")
        u.startsWith("https://") -> "wss://" + u.removePrefix("https://")
        u.startsWith("ws://") || u.startsWith("wss://") -> u
        else -> "ws://$u"
    }
    return if (u.endsWith("/ws")) u else "$u/ws"
}

fun buildPairingUri(wsUrl: String, token: String): String =
    "potion://pair?url=${encodeQueryComponent(wsUrl)}&token=${encodeQueryComponent(token)}"

/**
 * Acepta el URI del QR (`potion://pair?url=…&token=…`) o un JSON `{"url":…,"token":…}`.
 * Devuelve null si falta alguno de los dos campos.
 */
fun parsePairingUri(raw: String): HubEndpoint? {
    val trimmed = raw.trim()
    if (trimmed.startsWith("potion://pair")) {
        val qIdx = trimmed.indexOf('?')
        if (qIdx < 0) return null
        val params = trimmed.substring(qIdx + 1).split('&').mapNotNull { part ->
            val eq = part.indexOf('=')
            if (eq <= 0) null else decodeQueryComponent(part.substring(0, eq)) to decodeQueryComponent(part.substring(eq + 1))
        }.toMap()
        val url = params["url"]?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        val token = params["token"]?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        return HubEndpoint(normalizeHubUrl(url), token)
    }
    if (trimmed.startsWith("{")) {
        val parsed = runCatching { json.decodeFromString(JsonPair.serializer(), trimmed) }.getOrNull() ?: return null
        if (parsed.url.isBlank() || parsed.token.isBlank()) return null
        return HubEndpoint(normalizeHubUrl(parsed.url), parsed.token.trim())
    }
    return null
}

@Serializable
private data class JsonPair(val url: String, val token: String)

private val json = Json { ignoreUnknownKeys = true }

private fun encodeQueryComponent(value: String): String = buildString(value.length) {
    for (b in value.encodeToByteArray()) {
        val c = b.toInt() and 0xFF
        val ch = c.toChar()
        if (ch in 'A'..'Z' || ch in 'a'..'z' || ch in '0'..'9' || ch == '-' || ch == '_' || ch == '.' || ch == '~') {
            append(ch)
        } else {
            append('%')
            append("0123456789ABCDEF"[c ushr 4])
            append("0123456789ABCDEF"[c and 0x0F])
        }
    }
}

private fun decodeQueryComponent(value: String): String {
    val out = ArrayList<Byte>(value.length)
    var i = 0
    while (i < value.length) {
        val c = value[i]
        if (c == '%' && i + 2 < value.length) {
            val hi = value[i + 1].digitToIntOrNull(16)
            val lo = value[i + 2].digitToIntOrNull(16)
            if (hi != null && lo != null) {
                out.add(((hi shl 4) or lo).toByte())
                i += 3
                continue
            }
        } else if (c == '+') {
            out.add(' '.code.toByte())
            i += 1
            continue
        }
        for (b in c.toString().encodeToByteArray()) out.add(b)
        i += 1
    }
    return out.toByteArray().decodeToString()
}
