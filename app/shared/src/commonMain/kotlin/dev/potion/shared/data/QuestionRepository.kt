package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.QuestionAnswer
import dev.potion.shared.protocol.QuestionSet
import dev.potion.shared.protocol.QuestionSetStatus
import dev.potion.shared.protocol.QuestionsAnswerPayload
import dev.potion.shared.protocol.QuestionsListPayload
import dev.potion.shared.protocol.Requests
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/**
 * Preguntas del agente (AskUserQuestion y clarify, docs/features/clarify.md): las pendientes al conectar,
 * las de una sesión al abrirla, y los cambios en vivo con `questions.changed`.
 */
class QuestionRepository(private val api: HubApi, scope: CoroutineScope) {
    private val _sets = MutableStateFlow<List<QuestionSet>>(emptyList())
    val sets: StateFlow<List<QuestionSet>> = _sets.asStateFlow()

    init {
        scope.onMessage(api) { msg -> if (msg is HubMessage.QuestionsChanged) upsert(msg.set) }
        scope.onEachConnect(api) { refresh(status = QuestionSetStatus.Pending) }
    }

    fun pending(sessionId: String? = null): List<QuestionSet> =
        _sets.value.filter { it.status == QuestionSetStatus.Pending && (sessionId == null || it.sessionId == sessionId) }

    suspend fun refresh(sessionId: String? = null, status: QuestionSetStatus? = null): List<QuestionSet> =
        api.call(Requests.QuestionsList, QuestionsListPayload(sessionId, status)).onEach { upsert(it) }

    suspend fun answer(setId: String, answers: Map<String, QuestionAnswer>): QuestionSet =
        api.call(Requests.QuestionsAnswer, QuestionsAnswerPayload(setId, answers)).also { upsert(it) }

    private fun upsert(s: QuestionSet) = _sets.update { list ->
        if (list.any { it.id == s.id }) list.map { if (it.id == s.id) s else it } else listOf(s) + list
    }
}
