package dev.potion.shared.protocol

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Revisión de planes (docs/decisions/0040, `hub/src/protocol/plan.ts`). */
@Serializable
enum class PlanStatus {
    @SerialName("pending") Pending,
    @SerialName("changes_requested") ChangesRequested,
    @SerialName("approved") Approved,
    @SerialName("expired") Expired,
}

@Serializable
enum class PlanAuthor {
    @SerialName("agent") Agent,
    @SerialName("user") User,
}

@Serializable data class PlanVersionMeta(
    val version: Int,
    val author: PlanAuthor,
    val createdAt: Long,
    val path: String? = null,
)

@Serializable data class PlanVersion(
    val planId: String,
    val version: Int,
    val author: PlanAuthor,
    val createdAt: Long,
    val path: String? = null,
    val text: String,
)

@Serializable data class PlanComment(
    val id: String,
    val version: Int,
    val block: Int,
    val quote: String,
    val text: String,
    val createdAt: Long,
    val sent: Boolean,
)

@Serializable data class PlanReview(
    val id: String,
    val sessionId: String,
    val personaId: String,
    val projectDir: String,
    val title: String,
    val status: PlanStatus,
    val awaiting: Boolean,
    val versions: List<PlanVersionMeta>,
    val comments: List<PlanComment>,
    val createdAt: Long,
    val updatedAt: Long,
)

@Serializable data class PlansListPayload(val sessionId: String? = null)
@Serializable data class PlanVersionPayload(val planId: String, val version: Int)
@Serializable data class PlanCommentPayload(val planId: String, val version: Int, val block: Int, val quote: String, val text: String)
@Serializable data class PlanCommentDeletePayload(val planId: String, val commentId: String)
@Serializable data class PlanEditPayload(val planId: String, val text: String)
@Serializable data class PlanIdPayload(val planId: String)
@Serializable data class PlanRequestChangesPayload(val planId: String, val message: String? = null)
