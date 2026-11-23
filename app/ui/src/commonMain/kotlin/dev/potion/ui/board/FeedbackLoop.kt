package dev.potion.ui.board

import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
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
