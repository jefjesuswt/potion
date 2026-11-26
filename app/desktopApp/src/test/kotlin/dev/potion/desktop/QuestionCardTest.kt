package dev.potion.desktop

import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.Column
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.runComposeUiTest
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.shared.protocol.QuestionAnswer
import dev.potion.shared.protocol.QuestionSet
import dev.potion.ui.chat.QuestionCard
import dev.potion.ui.theme.PotionTheme
import kotlinx.serialization.builtins.ListSerializer
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse

/** Estados de docs/features/clarify.md sobre la tarjeta real, con el fixture compartido. */
@OptIn(ExperimentalTestApi::class)
class QuestionCardTest {
    private val sets: List<QuestionSet> = ProtocolJson.decodeFromString(
        ListSerializer(QuestionSet.serializer()),
        File("../../protocol/examples/question-sets.json").readText(),
    )
    private val set = sets[0]
    private fun tag(q: String, o: String) = "q_${set.id}_${q}_$o"

    @Test fun pendienteMarcaLaRecomendadaYEnviaTodoDeUnaVez() = runComposeUiTest {
        var sent: Map<String, QuestionAnswer>? = null
        setContent {
            PotionTheme(dark = true) {
                Column(Modifier.verticalScroll(rememberScrollState())) { QuestionCard(set, null, { sent = it }) }
            }
        }
        onNodeWithText("Clarify: notificaciones push").assertExists()
        onNodeWithText("Waiting for your answer").assertExists()
        onNodeWithText("A. ALCANCE").assertExists()
        onNodeWithText("★ ¿Las notificaciones son solo de permisos o de todo lo que espera al usuario?").assertExists()
        onNodeWithText("Decided").assertExists()
        assertEquals(5, onAllNodesWithText("Recommended").fetchSemanticsNodes().size)
        onNodeWithTag(tag("Q1", "a")).assertIsSelected()
        onNodeWithTag(tag("Q1", "b")).assertIsNotSelected()
        onNodeWithTag(tag("Q2", "a")).assertIsOn()
        onNodeWithTag(tag("Q3", "other")).assertDoesNotExist()

        onNodeWithTag(tag("Q1", "b")).performScrollTo().performClick()
        onNodeWithTag(tag("Q2", "c")).performScrollTo().performClick()
        onNodeWithTag(tag("Q1", "a")).assertIsNotSelected()
        onNodeWithTag(tag("Q2", "c")).assertIsOn()
        onNodeWithTag(tag("Q2", "b")).assertIsOff()
        onNodeWithTag("q_note_${set.id}_Q3").performScrollTo().performTextInput("En ~/.potion/ntfy")
        onNodeWithTag(tag("Q6", "other")).performScrollTo().performClick()
        onNodeWithTag("questions_submit_${set.id}").performScrollTo().performClick()

        val answers = sent!!
        assertEquals(QuestionAnswer(listOf("b"), ""), answers["Q1"])
        assertEquals(listOf("a", "c"), answers["Q2"]!!.options)
        assertEquals(QuestionAnswer(emptyList(), "En ~/.potion/ntfy"), answers["Q3"])
        // «Otra» sin nota no se manda (el hub la rechazaría); Q6 queda sin respuesta.
        assertFalse("Q6" in answers)
        assertFalse("Q7" in answers, "las decididas no se mandan")
        assertFalse("Q8" in answers, "una abierta vacía no se manda")
    }

    @Test fun respondidaEsDeSoloLectura() = runComposeUiTest {
        val answered = sets[1]
        setContent { PotionTheme(dark = true) { QuestionCard(answered, null, {}) } }
        onNodeWithText("Answered").assertExists()
        onNodeWithText("→ Resumen").assertExists()
        onNodeWithText("Con enlaces a los archivos").assertExists()
        onNodeWithText("Formato").assertExists()
        onNodeWithTag("questions_submit_${answered.id}").assertDoesNotExist()
        onNodeWithTag("q_${answered.id}_q1_a").assertDoesNotExist()
    }
}
