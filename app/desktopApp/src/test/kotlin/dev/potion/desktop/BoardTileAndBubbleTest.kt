package dev.potion.desktop

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.PersonaSummary
import androidx.compose.ui.test.onNodeWithContentDescription
import dev.potion.ui.board.BoardQuery
import dev.potion.ui.board.BoardScreen
import dev.potion.shared.protocol.VerdictValue
import dev.potion.shared.protocol.Verdict
import dev.potion.shared.protocol.Actor
import dev.potion.shared.protocol.EvidenceKind
import dev.potion.shared.protocol.Evidence
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.SessionEvent.UserMessage.Mode
import dev.potion.shared.transcript.TranscriptItem
import dev.potion.ui.chat.TranscriptRow
import dev.potion.ui.components.AgentBubble
import dev.potion.ui.components.UserBubble
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionColors
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue

/** Fallos de interfaz vistos en escritorio: nombres que pisaban el pie de la tarjeta y markdown sin pintar en tus mensajes. */
@OptIn(ExperimentalTestApi::class)
class BoardTileAndBubbleTest {
    private val personas = listOf(
        PersonaSummary("kai", "Kai", "worker", "sonnet", "teal", "cloud"),
        PersonaSummary("rex", "Rex", "revisor", "opus", "ember", "hexagon"),
    )

    @Test fun laTarjetaMuestraLasMascotasSinNombresCortados() = runComposeUiTest {
        val card = Card(
            "c1", "/p", "El menú de modelos se abre", "", status = CardStatus.Verified, assignees = listOf("kai", "rex"),
            evidence = List(6) { Evidence("e$it", "/e/$it.png", EvidenceKind.Screenshot, Actor.Human, 1) },
            verdicts = listOf(Verdict("v1", VerdictValue.PASS, "ok", emptyList(), Actor.Session("s1", "rex"), 2)),
            comments = emptyList(), createdAt = 1, updatedAt = 2,
        )
        setContent {
            PotionTheme(dark = true) {
                BoardScreen(listOf(card), personas, BoardQuery(), {}, null, {}, null, {}, {}, { _, _ -> }, null, wide = true)
            }
        }
        onNodeWithText("6 evidence · PASS by Rex").assertIsDisplayed()
        // Antes: "Kai, Rex" sin hueco se partía y se veía "Kai," o media "R". Ahora, solo mascotas; los nombres, para el lector.
        onNodeWithText("Kai, Rex").assertDoesNotExist()
        onNodeWithContentDescription("Kai, Rex").assertExists()
    }

    @Test fun tuMensajePintaMarkdownYSeAjustaAlTexto() = runComposeUiTest {
        setContent {
            PotionTheme(dark = true) {
                Surface(Modifier.fillMaxSize(), color = Potion.colors.bg) {
                    TranscriptRow(TranscriptItem.User("u1", "**Rex:** hola", Mode.Steer, 1))
                }
            }
        }
        onNodeWithText("Rex: hola").assertIsDisplayed()
        val bubble = onNodeWithText("Rex: hola").getBoundsInRoot()
        val width = bubble.right - bubble.left
        assertTrue(width < 200.dp, "la burbuja de un mensaje corto no debe ocupar todo el ancho ($width)")
    }

    @Test fun codigoEnLineaEnTuBurbujaTieneContrasteYEnLaDelAgenteNoCambia() = runComposeUiTest {
        for ((dark, palette) in listOf(false to PotionColors.Light, true to PotionColors.Dark)) {
            setContent {
                PotionTheme(dark = dark) {
                    Column(Modifier.fillMaxSize()) {
                        UserBubble("Ejecuta `ls -la` con Bash", markdown = true, modifier = Modifier.testTag("user_bubble"))
                        AgentBubble("Usa `ls -la` para listar", modifier = Modifier.testTag("agent_bubble"))
                    }
                }
            }
            val userText = onNodeWithText("Ejecuta  ls -la  con Bash").fetchSemanticsNode().config[SemanticsProperties.Text].first()
            val userCodeSpan = userText.spanStyles.first { userText.text.substring(it.start, it.end).contains("ls -la") }.item
            assertNotEquals(palette.surface2, userCodeSpan.background, "en tu burbuja el código inline no puede usar surface2 (dark=$dark)")
            assertEquals(palette.onBubbleMe, userCodeSpan.color, "el texto de código inline en tu burbuja debe usar onBubbleMe (dark=$dark)")
            val userBg = userCodeSpan.background.compositeOver(palette.bubbleMe)
            val ratio = contrastRatio(userCodeSpan.color, userBg)
            assertTrue(ratio >= 4.5f, "contraste insuficiente en tu burbuja (dark=$dark): $ratio")

            val agentText = onNodeWithText("Usa  ls -la  para listar").fetchSemanticsNode().config[SemanticsProperties.Text].first()
            val agentCodeSpan = agentText.spanStyles.first { agentText.text.substring(it.start, it.end).contains("ls -la") }.item
            assertEquals(palette.surface2, agentCodeSpan.background, "la burbuja del agente debe seguir usando surface2 (dark=$dark)")
            assertEquals(Color.Unspecified, agentCodeSpan.color, "el agente hereda su color normal de texto (dark=$dark)")
        }
    }

    private fun contrastRatio(a: Color, b: Color): Float {
        val l1 = maxOf(a.luminance(), b.luminance())
        val l2 = minOf(a.luminance(), b.luminance())
        return (l1 + 0.05f) / (l2 + 0.05f)
    }
}
