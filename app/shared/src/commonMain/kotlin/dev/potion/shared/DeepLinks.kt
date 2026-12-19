package dev.potion.shared

/**
 * Rutas web de los enlaces `potion://` (0052 §6, docs/web-migration.md 1.5, 0057 T2).
 * Android las carga en la WebView; el escritorio puede reutilizar la misma tabla.
 */
object DeepLinks {
    /**
     * `potion://session/<id>` → `/session/<id>`; `potion://task/<id>` → `/task/<id>`;
     * `potion://card/<id>` → `/card/<id>` (enlace viejo, la web lo redirige a `/task/<id>`).
     */
    fun route(uri: String?): String? {
        val raw = uri?.trim().orEmpty()
        if (!raw.startsWith("potion://")) return null
        val rest = raw.removePrefix("potion://")
        val host = rest.substringBefore('/').substringBefore('?').substringBefore('#')
        val path = rest.substringAfter('/', "").substringBefore('?').substringBefore('#').trim()
        if (path.isEmpty()) return null
        return when (host) {
            "session" -> "/session/$path"
            "task" -> "/task/$path"
            "card" -> "/card/$path"
            else -> null
        }
    }

    /**
     * A dónde lleva tocar una notificación: veredicto → task (o card si solo trae el id legacy);
     * permiso, plan, pregunta, error o turno → sesión. Sin ids, la portada.
     */
    fun notificationRoute(kind: String?, sessionId: String?, taskId: String?, cardId: String?): String? {
        val target = when {
            !taskId.isNullOrBlank() -> "/task/$taskId"
            !cardId.isNullOrBlank() -> "/card/$cardId"
            else -> null
        }
        return when {
            kind == "verdict" && target != null -> target
            !sessionId.isNullOrBlank() -> "/session/$sessionId"
            target != null -> target
            else -> null
        }
    }
}
