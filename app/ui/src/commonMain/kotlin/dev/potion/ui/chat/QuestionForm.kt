package dev.potion.ui.chat

import dev.potion.shared.protocol.OTHER_OPTION_ID
import dev.potion.shared.protocol.Question
import dev.potion.shared.protocol.QuestionAnswer
import dev.potion.shared.protocol.QuestionSet

/**
 * Lo que el usuario lleva marcado en un set pendiente (docs/features/clarify.md), antes de enviarlo.
 * Sin tocar, una pregunta trae marcada la opción recomendada.
 */
data class QuestionForm(
    val choices: Map<String, List<String>> = emptyMap(),
    val notes: Map<String, String> = emptyMap(),
) {
    fun chosen(q: Question): List<String> =
        choices[q.id] ?: q.options.filter { it.recommended == true }.map { it.id }.take(1)

    fun note(q: Question): String = notes[q.id].orEmpty()

    /** Radio: elige esa opción. Casillas: la marca o desmarca. */
    fun toggle(q: Question, optionId: String): QuestionForm {
        val current = chosen(q)
        val next = when {
            q.multiple != true -> listOf(optionId)
            optionId in current -> current - optionId
            else -> current + optionId
        }
        return copy(choices = choices + (q.id to next))
    }

    fun withNote(q: Question, text: String) = copy(notes = notes + (q.id to text))

    /** Todo para un solo `questions.answer`. «Otra» sin texto no dice nada: se quita para que el hub no rechace el set. */
    fun answers(set: QuestionSet): Map<String, QuestionAnswer> =
        set.questions.filter { it.decided == null }.mapNotNull { q ->
            val note = note(q).trim()
            val options = chosen(q).let { if (note.isEmpty()) it - OTHER_OPTION_ID else it }
            if (options.isEmpty() && note.isEmpty()) null else q.id to QuestionAnswer(options, note)
        }.toMap()
}
