package dev.potion.shared

import dev.potion.shared.data.MemoryProposalRepository
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.MemoryProposal
import dev.potion.shared.protocol.MemoryProposalDecision
import dev.potion.shared.protocol.MemoryProposalResolvePayload
import dev.potion.shared.protocol.MemoryProposalStatus
import dev.potion.shared.protocol.MemoryReflectPayload
import dev.potion.shared.protocol.ProtocolJson
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.builtins.ListSerializer
import kotlin.test.Test
import kotlin.test.assertEquals

class MemoryProposalRepositoryTest {
    private val pending = MemoryProposal("mp-1", "kai", "s-1", "- Usa runCurrent en tests.", "Evita carreras.", MemoryProposalStatus.Pending, 100L)

    @Test fun cargaResuelveYActualizaEnVivo() = runTest {
        val api = FakeApi()
        val approved = pending.copy(status = MemoryProposalStatus.Approved, resolvedAt = 200L)
        api.answers["memory.proposals.list"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(ListSerializer(MemoryProposal.serializer()), listOf(pending)))
        api.answers["memory.proposal.resolve"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(MemoryProposal.serializer(), approved))
        api.answers["memory.reflect"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(ListSerializer(MemoryProposal.serializer()), listOf(pending.copy(id = "mp-2"))))

        val repo = MemoryProposalRepository(api, backgroundScope)
        runCurrent()
        assertEquals(listOf(pending), repo.proposals.value)

        val resolved = repo.resolve("mp-1", MemoryProposalDecision.Approve)
        assertEquals(approved, resolved)
        assertEquals(MemoryProposalResolvePayload("mp-1", MemoryProposalDecision.Approve), api.payloads.last())
        assertEquals(listOf(approved), repo.proposals.value)

        val added = repo.reflect("s-2")
        assertEquals(MemoryReflectPayload("s-2"), api.payloads.last())
        assertEquals(listOf("mp-2", "mp-1"), repo.proposals.value.map { it.id })
        assertEquals(1, added.size)

        val rejected = pending.copy(id = "mp-2", status = MemoryProposalStatus.Rejected, resolvedAt = 300L)
        api.messages.emit(HubMessage.MemoryProposalChanged(rejected))
        runCurrent()
        assertEquals(MemoryProposalStatus.Rejected, repo.proposals.value.first { it.id == "mp-2" }.status)
    }
}
