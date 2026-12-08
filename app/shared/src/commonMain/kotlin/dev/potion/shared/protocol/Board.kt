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
    /** Commit (HEAD) sobre el que corrieron los gates: el revisor lo compara con el PR. */
    val head: String? = null,
    /** Había cambios sin confirmar al correr: el HEAD coincide con el PR pero se probó más código. */
    val dirty: Boolean? = null,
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
    /** Arena best-of-N (0031), si se lanzó una. */
    val arena: Arena? = null,
    val createdAt: Long,
    val updatedAt: Long,
    /** Proyecto de la tarjeta (el repo principal si se creó en un worktree); ausente en tarjetas antiguas. */
    val environment: String? = null,
    /** Instante en que se archivó; ausente = en el tablero. Solo done se archiva; desarchivar vuelve a done. */
    val archivedAt: Long? = null,
) {
    /** El environment de la tarjeta: el del hub o, si falta, [projectDir]. */
    val environmentKey: String get() = environment ?: projectDir
}

/** Enlace firmado a un archivo de evidencia: [path] es relativa al hub (`/evidence?...`). */
@Serializable
data class EvidenceLink(val path: String, val expiresAt: Long)

@Serializable data class BoardGetPayload(val projectDir: String? = null)
@Serializable data class BoardArchivedPayload(val projectDir: String? = null)
@Serializable data class CardArchivePayload(val cardId: String)
@Serializable data class CardCreatePayload(val projectDir: String, val title: String, val body: String = "", val feature: String? = null)
@Serializable data class CardMovePayload(val cardId: String, val to: CardStatus, val reason: String? = null)
@Serializable data class CardCommentPayload(val cardId: String, val text: String)
@Serializable data class EvidenceLinkPayload(val cardId: String, val evidenceId: String)
@Serializable
enum class ArenaStatus {
    @SerialName("running") Running, @SerialName("judging") Judging, @SerialName("decided") Decided,
    @SerialName("promoted") Promoted, @SerialName("discarded") Discarded,
}

/** Un intento de la arena: una persona hace la tarjeta en su worktree ([branch]). */
@Serializable
data class ArenaAttempt(
    val id: String,
    val personaId: String,
    val sessionId: String,
    val dir: String,
    val branch: String,
    /** "working" mientras su sesión sigue; "done" cuando acabó y pasó por los gates. */
    val status: String,
    val gateRun: GateRun? = null,
    val added: Int? = null,
    val removed: Int? = null,
    val score: Double? = null,
    val reason: String? = null,
) {
    val done: Boolean get() = status == "done"
}

/** 2 o 3 intentos de la misma tarjeta; un juez los puntúa a ciegas y tú eliges cuál se queda. */
@Serializable
data class Arena(
    val status: ArenaStatus,
    val judgePersonaId: String,
    val attempts: List<ArenaAttempt>,
    val winnerId: String? = null,
    val error: String? = null,
    val promotedId: String? = null,
) {
    /** Se puede elegir (o descartar) hasta que se eligió o se descartó. */
    val open: Boolean get() = status != ArenaStatus.Promoted && status != ArenaStatus.Discarded
}

@Serializable data class CardArenaStartPayload(val cardId: String, val personaIds: List<String>, val judgePersonaId: String? = null)
@Serializable data class CardArenaPromotePayload(val cardId: String, val attemptId: String)
@Serializable data class CardArenaDiscardPayload(val cardId: String)
@Serializable data class CardReviewPayload(val cardId: String, val personaId: String)
@Serializable data class VerdictSubmitPayload(val cardId: String, val verdict: VerdictValue, val reason: String, val evidenceIds: List<String>)
