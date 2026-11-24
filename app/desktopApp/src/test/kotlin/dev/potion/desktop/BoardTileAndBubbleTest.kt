package dev.potion.desktop

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.getBoundsInRoot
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
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test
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
}
