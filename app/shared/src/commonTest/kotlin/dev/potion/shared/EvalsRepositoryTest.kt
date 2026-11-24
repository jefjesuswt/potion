package dev.potion.shared

import dev.potion.shared.data.PersonaRepository
import dev.potion.shared.protocol.EvalOutcome
import dev.potion.shared.protocol.EvalResult
import dev.potion.shared.protocol.EvalRunPayload
import dev.potion.shared.protocol.EvalsListPayload
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.shared.protocol.SoulVariant
import dev.potion.shared.protocol.VariantScore
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonArray
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalCoroutinesApi::class)
class EvalsRepositoryTest {
    private val sample = EvalResult(
        id = "ev-1",
        createdAt = 100L,
        basePersonaId = "kai",
        judgePersonaId = "rex",
        task = "Explica git worktree",
        rubric = "Claridad",
        scores = listOf(
            VariantScore("soul-breve", 9.0, "Directo", "Un worktree...", EvalOutcome.Success),
            VariantScore("soul-actual", 4.0, "Largo", "Git es...", EvalOutcome.Success),
        ),
        winner = "soul-breve",
        blindMapping = mapOf("A" to "soul-breve", "B" to "soul-actual"),
        judgeRaw = "{}",
    )

    @Test fun evalsListaPorPersonaYRunEnviaPayload() = runTest {
        val api = FakeApi()
        api.answers["personas.list"] = CompletableDeferred(JsonArray(emptyList()))
        api.answers["evals.list"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(ListSerializer(EvalResult.serializer()), listOf(sample)))
        api.answers["evals.run"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(EvalResult.serializer(), sample))

        val repo = PersonaRepository(api, backgroundScope)
        advanceUntilIdle()
        val listed = repo.evals("kai")
        assertEquals(listOf(sample), listed)
        assertEquals("evals.list", api.calls.last())
        assertEquals(EvalsListPayload("kai"), api.payloads.last())

        val req = EvalRunPayload(
            task = "Explica git worktree",
            basePersonaId = "kai",
            variants = listOf(SoulVariant("soul-breve", "Breve."), SoulVariant("soul-actual", "Largo.")),
            judgePersonaId = "rex",
            rubric = "Claridad",
        )
        val ran = repo.runEval(req)
        assertEquals(sample, ran)
        assertEquals("evals.run", api.calls.last())
        assertEquals(req, api.payloads.last())
    }
}
