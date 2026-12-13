package dev.potion.shared

/**
 * Rutas web de los enlaces `potion://` (0052 §6, docs/web-migration.md 1.5).
 * Android las carga en la WebView; el escritorio puede reutilizar la misma tabla.
 */
object DeepLinks {
    /** `potion://session/<id>` → `/session/<id>`; `potion://card/<id>` → `/card/<id>`. */
    fun route(uri: String?): String? {
        val raw = uri?.trim().orEmpty()
        if (!raw.startsWith("potion://")) return null
        val rest = raw.removePrefix("potion://")
        val host = rest.substringBefore('/').substringBefore('?').substringBefore('#')
        val path = rest.substringAfter('/', "").substringBefore('?').substringBefore('#').trim()
        if (path.isEmpty()) return null
        return when (host) {
            "session" -> "/session/$path"
            "card" -> "/card/$path"
            else -> null
        }
    }

    /**
     * A dónde lleva tocar una notificación: veredicto → tarjeta; permiso, plan, pregunta,
     * error o turno → sesión. Sin ids, la portada.
     */
    fun notificationRoute(kind: String?, sessionId: String?, cardId: String?): String? = when {
        kind == "verdict" && !cardId.isNullOrBlank() -> "/card/$cardId"
        !sessionId.isNullOrBlank() -> "/session/$sessionId"
        !cardId.isNullOrBlank() -> "/card/$cardId"
        else -> null
    }
}
