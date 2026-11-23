package dev.potion.shared.protocol

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// Espejo de hub/src/protocol/board.ts (SPEC §11). Las reglas de movimiento las aplica el hub.

/** Columnas del kanban, en el orden del tablero. */
@Serializable
enum class CardStatus {
    @SerialName("backlog") Backlog, @SerialName("ready") Ready, @SerialName("in_progress") InProgress,
    @SerialName("review") Review, @SerialName("verified") Verified, @SerialName("done") Done, @SerialName("blocked") Blocked,
}

/** Quién actúa sobre el tablero: tú desde la app, o una sesión de agente. */
@Serializable
sealed interface Actor {
    @Serializable @SerialName("human") data object Human : Actor
    @Serializable @SerialName("session") data class Session(val sessionId: String, val personaId: String) : Actor
}

@Serializable
enum class EvidenceKind {
    @SerialName("test") Test, @SerialName("screenshot") Screenshot, @SerialName("video") Video,
    @SerialName("log") Log, @SerialName("trace") Trace, @SerialName("other") Other,
}

@Serializable
data class Evidence(val id: String, val path: String, val kind: EvidenceKind, val addedBy: Actor, val addedAt: Long) {
    val fileName: String get() = path.substringAfterLast('/').substringAfterLast('\\')
}

@Serializable
enum class VerdictValue { PASS, FAIL, BLOCKED }

@Serializable
data class Verdict(
    val id: String,
    val verdict: VerdictValue,
    val reason: String,
    val evidenceIds: List<String>,
    val by: Actor,
    val createdAt: Long,
)

@Serializable
data class CardComment(val id: String, val text: String, val by: Actor, val createdAt: Long)

@Serializable
data class Card(
    val id: String,
    val projectDir: String,
    val title: String,
    val body: String,
    val feature: String? = null,
    val status: CardStatus,
    /** Sesión que hizo el trabajo: nunca puede dar el PASS que lleva la tarjeta a "verified". */
    val ownerSessionId: String? = null,
    val assignees: List<String>,
    val blockedReason: String? = null,
    val evidence: List<Evidence>,
    val verdicts: List<Verdict>,
    val comments: List<CardComment>,
    val createdAt: Long,
    val updatedAt: Long,
)

/** Enlace firmado a un archivo de evidencia: [path] es relativa al hub (`/evidence?...`). */
@Serializable
data class EvidenceLink(val path: String, val expiresAt: Long)

@Serializable data class BoardGetPayload(val projectDir: String? = null)
@Serializable data class CardCreatePayload(val projectDir: String, val title: String, val body: String = "", val feature: String? = null)
@Serializable data class CardMovePayload(val cardId: String, val to: CardStatus, val reason: String? = null)
@Serializable data class CardCommentPayload(val cardId: String, val text: String)
@Serializable data class EvidenceLinkPayload(val cardId: String, val evidenceId: String)
@Serializable data class CardReviewPayload(val cardId: String, val personaId: String)
@Serializable data class VerdictSubmitPayload(val cardId: String, val verdict: VerdictValue, val reason: String, val evidenceIds: List<String>)
