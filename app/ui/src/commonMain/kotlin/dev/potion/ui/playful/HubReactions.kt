package dev.potion.ui.playful

import dev.potion.shared.protocol.Actor
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.GateStatus
import dev.potion.shared.protocol.Routine
import dev.potion.shared.protocol.RoutineRunStatus
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

/** Un momento que avisó el hub y la persona que reacciona (null = Potion). */
data class HubMoment(val moment: ReactionMoment, val personaId: String?)

/**
 * Lo que reacciona entre dos versiones del tablero. Solo cuenta lo visto en vivo: una tarjeta que no
 * estaba en [before] (primera carga) no reacciona.
 */
fun boardMoments(before: List<Card>, after: List<Card>): List<HubMoment> {
    val known = before.associateBy { it.id }
    return after.flatMap { card ->
        val prev = known[card.id] ?: return@flatMap emptyList()
        listOfNotNull(verifiedMoment(prev, card), gatesMoment(prev, card))
    }
}

private fun verifiedMoment(prev: Card, card: Card): HubMoment? {
    if (card.status != CardStatus.Verified || prev.status == CardStatus.Verified) return null
    val by = card.verdicts.lastOrNull()?.by as? Actor.Session
    return HubMoment(ReactionMoment.CardVerified, by?.personaId)
}

/** Una pasada completa (sin `only`) que acaba en verde o rojo, desde `running` o desde otra pasada. */
private fun gatesMoment(prev: Card, card: Card): HubMoment? {
    val run = card.gateRun?.takeIf { it.only == null } ?: return null
    val moment = when (run.status) {
        GateStatus.Passed -> ReactionMoment.GatesPassed
        GateStatus.Failed -> ReactionMoment.GatesFailed
        else -> return null
    }
    val old = prev.gateRun
    val fresh = old == null || old.startedAt != run.startedAt || old.status == GateStatus.Running
    return if (fresh) HubMoment(moment, card.assignees.firstOrNull()) else null
}

/** Una rutina que acaba bien: pasa a `success` o corre otra vez (`lastRunAt` distinto). Las nuevas no cuentan. */
fun routineMoments(before: List<Routine>, after: List<Routine>): List<HubMoment> {
    val known = before.associateBy { it.id }
    return after.mapNotNull { r ->
        val prev = known[r.id] ?: return@mapNotNull null
        val done = r.lastStatus == RoutineRunStatus.Success &&
            (prev.lastStatus != RoutineRunStatus.Success || prev.lastRunAt != r.lastRunAt)
        if (done) HubMoment(ReactionMoment.RoutineDone, r.personaId) else null
    }
}

/** Reacciona a los cambios del tablero y de las rutinas mientras dura la llamada. */
suspend fun watchHubReactions(cards: StateFlow<List<Card>>, routines: StateFlow<List<Routine>>, reactions: Reactions) = coroutineScope {
    launch { cards.collectChanges(::boardMoments, reactions) }
    launch { routines.collectChanges(::routineMoments, reactions) }
}

private suspend fun <T> StateFlow<T>.collectChanges(diff: (T, T) -> List<HubMoment>, reactions: Reactions) {
    var before = value
    collect { after ->
        diff(before, after).forEach { reactions.reactFor(it.moment, it.personaId) }
        before = after
    }
}
