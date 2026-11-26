package dev.potion.shared.protocol

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Id reservado de la opción «Otra»: la respuesta es la nota (hub/src/protocol/questions.ts). */
const val OTHER_OPTION_ID = "other"

@Serializable
enum class QuestionSetStatus {
    @SerialName("pending") Pending,
    @SerialName("answered") Answered,
    @SerialName("expired") Expired,
}

@Serializable
enum class QuestionSource {
    @SerialName("ask") Ask,
    @SerialName("clarify") Clarify,
}

@Serializable data class QuestionOption(
    val id: String,
    val text: String,
    val detail: String? = null,
    val recommended: Boolean? = null,
)

/** Sin opciones es abierta; con [decided] solo se muestra (docs/features/clarify.md). */
@Serializable data class Question(
    val id: String,
    val title: String,
    val group: String? = null,
    val header: String? = null,
    val context: String? = null,
    val key: Boolean? = null,
    val multiple: Boolean? = null,
    val options: List<QuestionOption>,
    val decided: String? = null,
)

@Serializable data class QuestionAnswer(val options: List<String>, val note: String = "")

@Serializable data class QuestionSet(
    val id: String,
    val sessionId: String,
    val personaId: String,
    val source: QuestionSource,
    val toolUseId: String? = null,
    val title: String? = null,
    val subtitle: String? = null,
    val questions: List<Question>,
    val status: QuestionSetStatus,
    val answers: Map<String, QuestionAnswer>? = null,
    val createdAt: Long,
    val resolvedAt: Long? = null,
)

@Serializable data class QuestionsListPayload(val sessionId: String? = null, val status: QuestionSetStatus? = null)

@Serializable data class QuestionsAnswerPayload(val setId: String, val answers: Map<String, QuestionAnswer>)
