package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.MemoryProposal
import dev.potion.shared.protocol.MemoryProposalDecision
import dev.potion.shared.protocol.MemoryProposalResolvePayload
import dev.potion.shared.protocol.MemoryProposalStatus
import dev.potion.shared.protocol.MemoryProposalsListPayload
import dev.potion.shared.protocol.MemoryReflectPayload
import dev.potion.shared.protocol.Requests
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/** Propuestas de memoria generadas por `reflect`; actualizadas en vivo con `memory.proposal.changed`. */
class MemoryProposalRepository(private val api: HubApi, scope: CoroutineScope) {
    private val _proposals = MutableStateFlow<List<MemoryProposal>>(emptyList())
    val proposals: StateFlow<List<MemoryProposal>> = _proposals.asStateFlow()

    init {
        scope.onMessage(api) { msg ->
            if (msg is HubMessage.MemoryProposalChanged) upsert(msg.proposal)
        }
        scope.onEachConnect(api) { refresh() }
    }

    suspend fun refresh(personaId: String? = null, status: MemoryProposalStatus? = null): List<MemoryProposal> =
        api.call(Requests.MemoryProposalsList, MemoryProposalsListPayload(personaId, status))
            .also { if (personaId == null && status == null) _proposals.value = it }

    suspend fun resolve(proposalId: String, decision: MemoryProposalDecision): MemoryProposal =
        api.call(Requests.MemoryProposalResolve, MemoryProposalResolvePayload(proposalId, decision)).also { upsert(it) }

    suspend fun reflect(sessionId: String): List<MemoryProposal> =
        api.call(Requests.MemoryReflect, MemoryReflectPayload(sessionId)).onEach { upsert(it) }

    private fun upsert(p: MemoryProposal) = _proposals.update { list ->
        if (list.any { it.id == p.id }) list.map { if (it.id == p.id) p else it } else listOf(p) + list
    }
}
