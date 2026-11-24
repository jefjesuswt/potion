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

/** Estado de un gate del harness en una pasada (docs/decisions/0024). */
@Serializable
enum class GateStatus { @SerialName("pending") Pending, @SerialName("running") Running, @SerialName("passed") Passed, @SerialName("failed") Failed }

/** Un comando de verificación en una pasada; [output] es el final de su salida si falló. */
@Serializable
data class GateStep(val name: String, val status: GateStatus, val durationMs: Long? = null, val output: String? = null)

/** Cuándo corrió una pasada: al acabar un turno del worker (solo los gates rápidos) o al pedir review (todos). */
@Serializable
enum class GateStage { @SerialName("turn") Turn, @SerialName("review") Review }

/** La última pasada de gates de una tarjeta. [stage] null = review (pasadas de antes de las etapas). */
@Serializable
data class GateRun(
    val status: GateStatus,
    val stage: GateStage? = null,
    /** Solo se volvió a correr este gate: no cuenta para review. */
    val only: String? = null,
    val steps: List<GateStep>,
    val fingerprint: String? = null,
    val startedAt: Long,
    val finishedAt: Long? = null,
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
    /** Gates del harness (.potion/harness.json) en la última petición de review. */
    val gateRun: GateRun? = null,
    /** Pasadas de gates seguidas que han fallado; 0 cuando una pasa. */
    val gateFailures: Int = 0,
    /** Últimas pasadas terminadas, la más reciente al final. */
    val gateHistory: List<GateRun> = emptyList(),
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
