package dev.potion.ui.board

import dev.potion.shared.protocol.Actor
import dev.potion.shared.protocol.ArenaStatus
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.GateStatus
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.protocol.VerdictValue

// El feedback loop de poteto en una tarjeta: construir → verificar (evidencia) → revisar (veredicto
// de otra sesión) → hecho (tú). Sale de lo que el hub ya guarda: columna, evidencia y veredictos.

enum class LoopStage(val label: String) { Build("Build"), Verify("Verify"), Review("Review"), Done("Done") }

enum class StepState { Done, Current, Failed, Todo }

data class LoopStep(val stage: LoopStage, val state: StepState)

fun loopSteps(card: Card): List<LoopStep> {
    val last = card.verdicts.lastOrNull()?.verdict
    val reached = when {
        card.status == CardStatus.Done -> 4
        card.status == CardStatus.Verified || last == VerdictValue.PASS -> 3
        card.evidence.isNotEmpty() -> 2
        card.status in setOf(CardStatus.Review, CardStatus.Verified) -> 1
        else -> 0
    }
    return LoopStage.entries.mapIndexed { i, s ->
        val state = when {
            i < reached -> StepState.Done
            i > reached -> StepState.Todo
            s == LoopStage.Review && last != null && last != VerdictValue.PASS -> StepState.Failed
            card.status == CardStatus.Blocked -> StepState.Failed
            else -> StepState.Current
        }
        LoopStep(s, state)
    }
}

/** Los nodos del pipeline de una tarjeta en el tablero: construir → gates → revisión → hecho. */
enum class PipeNode(val label: String) { Build("Build"), Gates("Gates"), Review("Review"), Done("Done") }

data class PipeStep(val node: PipeNode, val state: StepState)

/**
 * Dónde está la tarjeta en su pipeline (D1). Sale de la columna, del último run de gates y de los veredictos.
 * A diferencia de [loopSteps], los gates son un nodo propio: es lo que más falla y lo que más se reintenta.
 */
fun pipelineSteps(card: Card): List<PipeStep> {
    val after = card.status in setOf(CardStatus.Review, CardStatus.Verified, CardStatus.Done)
    val last = card.verdicts.lastOrNull()?.verdict
    val gates = when (card.gateRun?.status) {
        null -> if (after) StepState.Done else StepState.Todo
        GateStatus.Pending, GateStatus.Running -> StepState.Current
        GateStatus.Failed -> StepState.Failed
        GateStatus.Passed -> StepState.Done
    }
    val build = when {
        card.status == CardStatus.Blocked -> StepState.Failed
        card.status in setOf(CardStatus.Backlog, CardStatus.Ready) -> StepState.Todo
        after -> StepState.Done
        gates == StepState.Done -> StepState.Done
        else -> StepState.Current
    }
    val review = when {
        card.status in setOf(CardStatus.Verified, CardStatus.Done) || last == VerdictValue.PASS -> StepState.Done
        last != null -> StepState.Failed
        card.status == CardStatus.Review -> StepState.Current
        else -> StepState.Todo
    }
    val done = if (card.status == CardStatus.Done) StepState.Done else StepState.Todo
    return listOf(PipeStep(PipeNode.Build, build), PipeStep(PipeNode.Gates, gates), PipeStep(PipeNode.Review, review), PipeStep(PipeNode.Done, done))
}

/** Reintentos: fallos seguidos de gates más veredictos FAIL desde el último PASS. */
fun retries(card: Card): Int {
    val sincePass = card.verdicts.takeLastWhile { it.verdict != VerdictValue.PASS }
    return (card.gateFailures ?: 0) + sincePass.count { it.verdict == VerdictValue.FAIL }
}

/** Umbral del badge de reintentos: ámbar desde 1, rojo desde [RETRY_ALERT] (el mismo que pausa los gates de turno en el hub). */
const val RETRY_ALERT = 3

enum class RetryLevel { None, Warn, Alert }

fun retryLevel(n: Int): RetryLevel = when {
    n >= RETRY_ALERT -> RetryLevel.Alert
    n >= 1 -> RetryLevel.Warn
    else -> RetryLevel.None
}

/** El historial de intentos: "Attempt 1: FAIL by Rex → Attempt 2: PASS by Rex". */
fun attemptHistory(card: Card, personas: List<PersonaSummary>): String? =
    card.verdicts.takeIf { it.isNotEmpty() }?.mapIndexed { i, v -> "Attempt ${i + 1}: ${v.verdict} by ${actorName(v.by, personas)}" }?.joinToString(" → ")

/** La línea del loop en el tablero: "6 evidence · PASS by Rex", "3 evidence · waiting review", "attempt 2 · 1 FAIL". */
fun loopSummary(card: Card, personas: List<PersonaSummary>): String {
    card.blockedReason?.let { return it }
    val ev = if (card.evidence.isEmpty()) "no evidence" else "${card.evidence.size} evidence"
    val last = card.verdicts.lastOrNull() ?: return if (card.status == CardStatus.Review) "$ev · waiting review" else ev
    if (last.verdict == VerdictValue.PASS) return "$ev · PASS by ${actorName(last.by, personas)}"
    val fails = card.verdicts.count { it.verdict == VerdictValue.FAIL }
    return "attempt ${card.verdicts.size + 1} · $fails FAIL"
}

/** Actividad actual de un paso del pipeline (docs/features/pipeline.md). */
enum class StepActivity { Running, Waiting, Ready, Passed, Failed, Idle }

/** Motivo por el que una tarjeta del tablero necesita al usuario (estado 13). */
enum class NeedsYouReason(val label: String) {
    Permission("Permission pending"),
    Question("Question for you"),
    ConfirmDone("Confirm it's done"),
}

/** Sesiones asociadas a una tarjeta: owner, intentos de arena y revisores. */
fun cardSessionIds(card: Card, sessions: List<SessionSummary> = emptyList()): Set<String> = buildSet {
    card.ownerSessionId?.let(::add)
    card.arena?.attempts.orEmpty().forEach { add(it.sessionId) }
    card.verdicts.forEach { (it.by as? Actor.Session)?.let { s -> add(s.sessionId) } }
    reviewerSessions(card, sessions).forEach { add(it.id) }
}

/** Sesiones que están revisando esta tarjeta (distintas del owner). */
fun reviewerSessions(card: Card, sessions: List<SessionSummary>): List<SessionSummary> {
    val verdictIds = card.verdicts.mapNotNullTo(HashSet()) { (it.by as? Actor.Session)?.sessionId }
    val reviewTitle = "Review: ${card.title}"
    return sessions.filter { s ->
        s.id != card.ownerSessionId && (s.title == reviewTitle || s.id in verdictIds)
    }
}

/**
 * Actividad del paso [step] de [card]. Si se pasa [previous] (el estado previo de ese mismo paso),
 * una transición reciente a [StepState.Done] o [StepState.Failed] devuelve [StepActivity.Passed] o [StepActivity.Failed].
 */
fun stepActivity(
    card: Card,
    step: PipeStep,
    sessions: List<SessionSummary> = emptyList(),
    previous: StepState? = null,
): StepActivity {
    if (previous != null && previous != step.state) {
        if (step.state == StepState.Done) return StepActivity.Passed
        if (step.state == StepState.Failed) return StepActivity.Failed
    }
    val owner = card.ownerSessionId?.let { id -> sessions.firstOrNull { it.id == id } }
    val buildSessions = buildList {
        owner?.let(::add)
        val arena = card.arena
        if (arena != null && arena.status == ArenaStatus.Running) {
            arena.attempts.mapNotNullTo(this) { a -> sessions.firstOrNull { it.id == a.sessionId } }
        }
    }
    return when (step.node) {
        PipeNode.Build -> when {
            card.status == CardStatus.Ready && step.state == StepState.Todo -> StepActivity.Ready
            card.status == CardStatus.Blocked -> StepActivity.Waiting
            step.state != StepState.Current -> StepActivity.Idle
            buildSessions.any { it.state == SessionState.Running || it.state == SessionState.Starting } -> StepActivity.Running
            buildSessions.any { it.state == SessionState.Queued || it.state == SessionState.WaitingPermission } -> StepActivity.Waiting
            else -> StepActivity.Idle
        }
        PipeNode.Gates -> when (card.gateRun?.status) {
            GateStatus.Running -> StepActivity.Running
            GateStatus.Pending -> StepActivity.Waiting
            else -> StepActivity.Idle
        }
        PipeNode.Review -> when {
            step.state != StepState.Current -> StepActivity.Idle
            reviewerSessions(card, sessions).any { it.state == SessionState.Running || it.state == SessionState.Starting } -> StepActivity.Running
            else -> StepActivity.Waiting
        }
        PipeNode.Done -> StepActivity.Idle
    }
}

/** Texto del tooltip de un paso del pipeline (estado 11 de docs/features/pipeline.md). */
fun stepTooltip(card: Card, step: PipeStep, sessions: List<SessionSummary> = emptyList()): String {
    val activity = stepActivity(card, step, sessions)
    val detail = when (step.node) {
        PipeNode.Build -> when {
            card.status == CardStatus.Blocked -> "blocked"
            step.state == StepState.Done -> "done"
            step.state == StepState.Failed -> "failed"
            activity == StepActivity.Waiting -> "waiting"
            activity == StepActivity.Running || step.state == StepState.Current -> "in progress"
            activity == StepActivity.Ready -> "ready"
            else -> "pending"
        }
        PipeNode.Gates -> when (step.state) {
            StepState.Done -> "passed"
            StepState.Failed -> {
                val n = card.gateFailures.takeIf { it > 0 }
                    ?: card.gateRun?.steps?.count { it.status == GateStatus.Failed }?.takeIf { it > 0 }
                if (n != null) "$n failed" else "failed"
            }
            StepState.Current -> if (activity == StepActivity.Running) "running" else "pending"
            StepState.Todo -> "pending"
        }
        PipeNode.Review -> when (step.state) {
            StepState.Done -> "approved"
            StepState.Failed -> "changes requested"
            StepState.Current -> if (activity == StepActivity.Running) "in review" else "waiting for a reviewer"
            StepState.Todo -> "pending"
        }
        PipeNode.Done -> when {
            step.state == StepState.Done -> "done"
            card.status == CardStatus.Verified -> "waiting for confirmation"
            else -> "pending"
        }
    }
    return "${step.node.label} · $detail"
}

/** Si una tarjeta espera acción del usuario y por qué (estado 13 de docs/features/pipeline.md). */
fun cardNeedsYou(
    card: Card,
    sessions: List<SessionSummary> = emptyList(),
    pendingPermissionSessionIds: Set<String> = emptySet(),
    pendingQuestionSessionIds: Set<String> = emptySet(),
): NeedsYouReason? {
    val ids = cardSessionIds(card, sessions)
    if (ids.any { it in pendingPermissionSessionIds } || sessions.any { it.id in ids && it.state == SessionState.WaitingPermission }) {
        return NeedsYouReason.Permission
    }
    if (ids.any { it in pendingQuestionSessionIds }) {
        return NeedsYouReason.Question
    }
    if (card.status == CardStatus.Verified) {
        return NeedsYouReason.ConfirmDone
    }
    // Review con PASS independiente (de otra sesión, con evidencia): falta tu «Mark done»
    // directo; el clic humano es la verificación (hub canDirectDone, tarjeta 6b26367e).
    if (canDirectDone(card)) {
        return NeedsYouReason.ConfirmDone
    }
    return null
}

/** Review → done directo: último veredicto PASS de otra sesión con evidencia (hub canDirectDone). */
fun canDirectDone(card: Card): Boolean {
    if (card.status != CardStatus.Review) return false
    val last = card.verdicts.lastOrNull() ?: return false
    if (last.verdict != VerdictValue.PASS) return false
    if ((last.by as? Actor.Session)?.sessionId == card.ownerSessionId) return false
    return last.evidenceIds.isNotEmpty()
}

/** La tarjeta ofrece «Mark done»: verificada, o en review con PASS independiente de un
 * agente (misma regla que el hub: pipeline.md estado 8). Si no hay PASS independiente, el hub
 * rechaza con needs_pass y el tablero enseña su motivo. */
fun canMarkDone(card: Card): Boolean {
    if (card.status == CardStatus.Verified) return true
    return canDirectDone(card)
}

/** Worker al que escribir desde el detalle (feature steer-desde-la-tarjeta, estados 1-4):
 * solo en curso, con owner y sesión viva. Sin owner, con la sesión parada o fuera de curso
 * no hay campo (GPUI `steer_target`). */
fun steerTarget(card: Card, sessions: List<SessionSummary>): SessionSummary? {
    if (card.status != CardStatus.InProgress) return null
    val owner = card.ownerSessionId ?: return null
    return sessions.firstOrNull { it.id == owner && it.state.isLive }
}
