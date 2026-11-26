package dev.potion.shared

import dev.potion.shared.data.QuestionRepository
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.Question
import dev.potion.shared.protocol.QuestionAnswer
import dev.potion.shared.protocol.QuestionOption
import dev.potion.shared.protocol.QuestionSet
import dev.potion.shared.protocol.QuestionSetStatus
import dev.potion.shared.protocol.QuestionSource
import dev.potion.shared.protocol.QuestionsAnswerPayload
import dev.potion.shared.protocol.QuestionsListPayload
import dev.potion.shared.protocol.ProtocolJson
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.builtins.ListSerializer
import kotlin.test.Test
import kotlin.test.assertEquals

class QuestionRepositoryTest {
    private val pending = QuestionSet(
        id = "qs-1", sessionId = "s-1", personaId = "kai", source = QuestionSource.Clarify,
        questions = listOf(Question("Q1", "¿Uno o dos?", options = listOf(QuestionOption("a", "Uno", recommended = true), QuestionOption("b", "Dos")))),
        status = QuestionSetStatus.Pending, createdAt = 100L,
    )

    @Test fun cargaLasPendientesRespondeYActualizaEnVivo() = runTest {
        val api = FakeApi()
        val answers = mapOf("Q1" to QuestionAnswer(listOf("a"), "ok"))
        val answered = pending.copy(status = QuestionSetStatus.Answered, answers = answers, resolvedAt = 200L)
        api.answers["questions.list"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(ListSerializer(QuestionSet.serializer()), listOf(pending)))
        api.answers["questions.answer"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(QuestionSet.serializer(), answered))

        val repo = QuestionRepository(api, backgroundScope)
        runCurrent()
        assertEquals(QuestionsListPayload(status = QuestionSetStatus.Pending), api.payloads.last())
        assertEquals(listOf(pending), repo.pending("s-1"))

        assertEquals(answered, repo.answer("qs-1", answers))
        assertEquals(QuestionsAnswerPayload("qs-1", answers), api.payloads.last())
        assertEquals(emptyList(), repo.pending())

        api.messages.emit(HubMessage.QuestionsChanged(pending.copy(id = "qs-2")))
        runCurrent()
        assertEquals(listOf("qs-2"), repo.pending().map { it.id })
    }
}
