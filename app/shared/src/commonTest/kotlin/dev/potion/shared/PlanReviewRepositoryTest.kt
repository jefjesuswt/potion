package dev.potion.shared

import dev.potion.shared.data.PlanReviewRepository
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.PlanAuthor
import dev.potion.shared.protocol.PlanCommentPayload
import dev.potion.shared.protocol.PlanIdPayload
import dev.potion.shared.protocol.PlanReview
import dev.potion.shared.protocol.PlanStatus
import dev.potion.shared.protocol.PlanVersionMeta
import dev.potion.shared.protocol.ProtocolJson
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.builtins.ListSerializer
import kotlin.test.Test
import kotlin.test.assertEquals

class PlanReviewRepositoryTest {
    private val plan = PlanReview(
        "plan-1", "s-1", "kai", "/p", "Add a README", PlanStatus.Pending, true,
        listOf(PlanVersionMeta(1, PlanAuthor.Agent, 100L, ".potion/plans/s-1-v1.md")), emptyList(), 100L, 100L,
    )

    @Test fun cargaComentaApruebaYActualizaEnVivo() = runTest {
        val api = FakeApi()
        val approved = plan.copy(status = PlanStatus.Approved, awaiting = false)
        api.answers["plans.list"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(ListSerializer(PlanReview.serializer()), listOf(plan)))
        api.answers["plan.comment"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(PlanReview.serializer(), plan))
        api.answers["plan.approve"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(PlanReview.serializer(), approved))

        val repo = PlanReviewRepository(api, backgroundScope)
        runCurrent()
        assertEquals(listOf(plan), repo.plans.value)
        assertEquals(plan, repo.forSession("s-1"))

        repo.comment("plan-1", 1, 0, "# Add a README", "Rename it")
        assertEquals(PlanCommentPayload("plan-1", 1, 0, "# Add a README", "Rename it"), api.payloads.last())

        assertEquals(approved, repo.approve("plan-1"))
        assertEquals(PlanIdPayload("plan-1"), api.payloads.last())
        assertEquals(PlanStatus.Approved, repo.plans.value.single().status)

        val v2 = approved.copy(status = PlanStatus.Pending, awaiting = true, versions = plan.versions + PlanVersionMeta(2, PlanAuthor.Agent, 200L))
        api.messages.emit(HubMessage.PlanChanged(v2))
        runCurrent()
        assertEquals(2, repo.plans.value.single().versions.size)
    }
}
