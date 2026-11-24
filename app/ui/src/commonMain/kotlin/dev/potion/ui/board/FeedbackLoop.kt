package dev.potion.ui.board

import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.GateStatus
import dev.potion.shared.protocol.PersonaSummary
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
