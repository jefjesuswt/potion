package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.PlanCommentDeletePayload
import dev.potion.shared.protocol.PlanCommentPayload
import dev.potion.shared.protocol.PlanEditPayload
import dev.potion.shared.protocol.PlanIdPayload
import dev.potion.shared.protocol.PlanRequestChangesPayload
import dev.potion.shared.protocol.PlanReview
import dev.potion.shared.protocol.PlanVersion
import dev.potion.shared.protocol.PlanVersionPayload
import dev.potion.shared.protocol.PlansListPayload
import dev.potion.shared.protocol.Requests
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/** Planes de las sesiones en plan mode (docs/features/plan-review.md); en vivo con `plan.changed`. */
class PlanReviewRepository(private val api: HubApi, scope: CoroutineScope) {
    private val _plans = MutableStateFlow<List<PlanReview>>(emptyList())
    val plans: StateFlow<List<PlanReview>> = _plans.asStateFlow()

    init {
        scope.onMessage(api) { msg -> if (msg is HubMessage.PlanChanged) upsert(msg.plan) }
        scope.onEachConnect(api) { refresh() }
    }

    suspend fun refresh(): List<PlanReview> =
        api.call(Requests.PlansList, PlansListPayload()).also { _plans.value = it }

    fun forSession(sessionId: String): PlanReview? = _plans.value.firstOrNull { it.sessionId == sessionId }

    suspend fun version(planId: String, version: Int): PlanVersion =
        api.call(Requests.PlanVersionGet, PlanVersionPayload(planId, version))

    suspend fun comment(planId: String, version: Int, block: Int, quote: String, text: String): PlanReview =
        api.call(Requests.PlanComment, PlanCommentPayload(planId, version, block, quote, text)).also { upsert(it) }

    suspend fun deleteComment(planId: String, commentId: String): PlanReview =
        api.call(Requests.PlanCommentDelete, PlanCommentDeletePayload(planId, commentId)).also { upsert(it) }

    suspend fun edit(planId: String, text: String): PlanReview =
        api.call(Requests.PlanEdit, PlanEditPayload(planId, text)).also { upsert(it) }

    suspend fun approve(planId: String): PlanReview =
        api.call(Requests.PlanApprove, PlanIdPayload(planId)).also { upsert(it) }

    suspend fun requestChanges(planId: String, message: String? = null): PlanReview =
        api.call(Requests.PlanRequestChanges, PlanRequestChangesPayload(planId, message)).also { upsert(it) }

    private fun upsert(p: PlanReview) = _plans.update { list ->
        if (list.any { it.id == p.id }) list.map { if (it.id == p.id) p else it } else listOf(p) + list
    }
}
