package dev.potion.ui.debate

import dev.potion.shared.client.HubError
import dev.potion.shared.data.DebateRepository
import dev.potion.ui.components.ActionRunner

/** Las acciones del resultado contra el hub. Guardar devuelve su error para enseñarlo junto al editor. */
class DebateOutcomeActions(
    private val debateId: String,
    private val debates: DebateRepository,
    private val actions: ActionRunner,
    private val onOpenBoard: () -> Unit,
) : OutcomeActions {
    override fun approve() = actions.run { debates.resolveOutcome(debateId, approve = true) }
    override fun discard() = actions.run { debates.resolveOutcome(debateId, approve = false) }
    override fun redraft() = actions.run { debates.redraftOutcome(debateId) }
    override fun openBoard() = onOpenBoard()
    override suspend fun save(draft: OutcomeDraft): String? =
        runCatching { debates.updateOutcome(debateId, draft.toJson()) }.exceptionOrNull()?.let { (it as? HubError)?.message ?: it.message ?: "Couldn't save." }
}
