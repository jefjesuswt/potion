package dev.potion.shared.protocol

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
enum class MemoryProposalStatus {
    @SerialName("pending") Pending,
    @SerialName("approved") Approved,
    @SerialName("rejected") Rejected,
}

@Serializable
enum class MemoryProposalDecision {
    @SerialName("approve") Approve,
    @SerialName("reject") Reject,
}

@Serializable data class MemoryProposal(
    val id: String,
    val personaId: String,
    val sessionId: String,
    val line: String,
    val reason: String,
    val status: MemoryProposalStatus,
    val createdAt: Long,
    val resolvedAt: Long? = null,
    val replaces: List<String> = emptyList(),
)

@Serializable data class MemoryProposalsListPayload(
    val personaId: String? = null,
    val status: MemoryProposalStatus? = null,
)

@Serializable data class MemoryProposalResolvePayload(
    val proposalId: String,
    val decision: MemoryProposalDecision,
)

@Serializable data class MemoryReflectPayload(val sessionId: String)
