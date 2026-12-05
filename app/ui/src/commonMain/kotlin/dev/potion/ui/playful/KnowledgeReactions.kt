package dev.potion.ui.playful

import dev.potion.shared.protocol.MemoryProposal
import dev.potion.shared.protocol.MemoryProposalDecision
import dev.potion.ui.settings.KnowledgeAccess

/** El momento de resolver una propuesta: aprobar una con `replaces` es una compactación. */
fun proposalMoment(decision: MemoryProposalDecision, proposal: MemoryProposal): ReactionMoment = when {
    decision == MemoryProposalDecision.Reject -> ReactionMoment.LearningRejected
    proposal.replaces.isNotEmpty() -> ReactionMoment.CompactionApproved
    else -> ReactionMoment.LearningApproved
}

/** Ajustes → Knowledge con reacciones: solo al llegar la respuesta correcta del hub (un fallo lanza y no reacciona). */
fun KnowledgeAccess.withReactions(reactions: Reactions) = KnowledgeAccess(
    loadUser = loadUser,
    saveUser = { text -> saveUser(text); reactions.react(ReactionMoment.UserSaved, persona = null) },
    loadPersona = loadPersona,
    savePersona = { profile -> savePersona(profile); reactions.reactFor(ReactionMoment.MemorySaved, profile.id) },
    proposals = proposals,
    resolveProposal = { id, decision ->
        resolveProposal(id, decision).also { reactions.reactFor(proposalMoment(decision, it), it.personaId) }
    },
    reflect = reflect,
)
