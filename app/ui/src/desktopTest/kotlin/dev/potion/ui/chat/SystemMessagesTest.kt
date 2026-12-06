package dev.potion.ui.chat

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.shared.protocol.SessionEventEnvelope
import dev.potion.shared.transcript.Transcript
import dev.potion.shared.transcript.TranscriptItem
import dev.potion.shared.transcript.TranscriptReducer
import dev.potion.ui.theme.PotionTheme
import kotlinx.serialization.builtins.ListSerializer
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** docs/features/mensajes-del-sistema.md, estados 1–6, con protocol/examples/system-messages.json. */
@OptIn(ExperimentalTestApi::class)
class SystemMessagesTest {
    private val events = ProtocolJson.decodeFromString(
        ListSerializer(SessionEventEnvelope.serializer()),
        File(System.getProperty("potion.protocolExamples"), "system-messages.json").readText(),
    )
    private val personas = listOf(PersonaSummary("ada", "Ada", "coordinador", "opus", "violet", "flask"))

    private fun items(session: String): List<TranscriptItem> =
        TranscriptReducer.reduceAll(Transcript.Empty, events.filter { it.sessionId == session }).items

    private fun androidx.compose.ui.test.ComposeUiTest.show(session: String) = setContent {
        PotionTheme(dark = true) { Column { items(session).forEach { TranscriptRow(it, personas) } } }
    }

    @Test fun avisoPlegadoYDesplegado() = runComposeUiTest {
        show("s-ada-1")
        onNodeWithText("Haz la pantalla de login y que Vera la verifique").assertExists()
        onNodeWithText("Agent update").assertExists()
        onNodeWithText("«Kai · pantalla de login» (s-kai-1) finished a turn: success.").assertExists()
        onAllNodesWithTag("potion_notice").assertCountEquals(1)
        onNodeWithText("[potion]", substring = true).assertDoesNotExist()
        onNodeWithText("Hecho.", substring = true).assertDoesNotExist()
        onNodeWithTag("potion_notice").performClick()
        onNodeWithText("Hecho.", substring = true).assertExists()
        onNodeWithTag("potion_notice").performClick()
        onNodeWithText("Hecho.", substring = true).assertDoesNotExist()
    }

    @Test fun deOtroAgenteGateYVeredictoDelRevisor() = runComposeUiTest {
        show("s-kai-1")
        onNodeWithTag("agent_message").assertExists()
        onNodeWithText("Ada").assertExists()
        val bubble = onNodeWithText("Implementa la tarjeta card-3", substring = true).getBoundsInRoot()
        assertTrue(bubble.left < 40.dp, "a la izquierda (${bubble.left})")
        onAllNodesWithTag("potion_notice").assertCountEquals(2)
        onNodeWithText("Gate").assertExists()
        onNodeWithText("The gate \"test\" failed when card card-3", substring = true).assertExists()
        onNodeWithText("Review verdict").assertExists()
        onNodeWithText("Card card-3 «Pantalla de login» was rejected (FAIL)", substring = true).assertExists()
    }

    @Test fun veredictoComoTarjeta() = runComposeUiTest {
        show("s-vera-1")
        onNodeWithText("Review request").assertExists()
        onNodeWithText("El diff hace lo pedido salvo un caso", substring = true).assertExists()
        onNodeWithText("\"verdict\"", substring = true).assertDoesNotExist()
        onNode(hasTestTag("verdict_card")).assertExists()
        onNodeWithText("FAIL").assertExists()
        onNodeWithText("El botón de entrar no se desactiva con el formulario vacío.").assertExists()
    }

    @Test fun hubAntiguoSinFromTodoTuyo() = runComposeUiTest {
        val old = items("s-ada-1").map { if (it is TranscriptItem.User) it.copy(from = null) else it }
        setContent { PotionTheme(dark = true) { Column { old.forEach { TranscriptRow(it, personas) } } } }
        onAllNodesWithTag("potion_notice").assertCountEquals(0)
        onNode(hasText("[potion]", substring = true)).assertExists()
    }

    @Test fun chipsYTexto() {
        assertEquals(listOf("Agent update", "Gate", "Review verdict", "Answers", "Review request", "Arena", "Debate", "Routine", "Potion"),
            listOf("child_turn", "gate", "verdict", "answers", "review", "arena", "debate", "routine", "futuro").map(::potionTopicLabel))
        assertEquals("hola", potionNoticeText("[potion] hola"))
    }
}
