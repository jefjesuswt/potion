package dev.potion.shared.protocol

import kotlinx.serialization.Serializable

/** Sobre común a todos los transportes (decisión 0052 §2). La app Android lo interpreta y publica la notificación local. */
@Serializable
data class PushPayload(
    val v: Int = 1,
    val kind: String,
    val title: String,
    val body: String = "",
    /** Id estable para retirar el aviso (`push.cancel`): permiso, plan, pregunta o `turn:<sessionId>`. */
    val tag: String,
    val sessionId: String? = null,
    val taskId: String? = null,
    /** Alias temporal del hub anterior; la app usa `taskId ?? cardId` (0057 T2). */
    val cardId: String? = null,
    val priority: Int = 3,
)

/** Lo que devuelve `push.status`: sin endpoints ni secretos. */
@Serializable
data class PushStatus(
    val transport: String,
    val detail: String,
    val connected: Boolean,
)

/** Canal de Android para cada aviso (decisión 0052 §3). */
fun pushChannelId(kind: String): String = when (kind) {
    "permission", "question", "plan" -> "potion_permissions"
    "error", "notice" -> "potion_errors"
    "verdict" -> "potion_verdicts"
    "turn" -> "potion_agent"
    else -> "potion_errors"
}

/** Sobres del transporte tal como viajan (`push.notify { payload }`, `push.cancel { tag }`). */
@Serializable
data class PushNotifyPayload(val payload: PushPayload)

@Serializable
data class PushCancelPayload(val tag: String)
