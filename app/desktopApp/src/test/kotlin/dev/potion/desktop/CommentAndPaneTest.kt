package dev.potion.desktop

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performMouseInput
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.board.CardDetail
import dev.potion.ui.board.mentionedImages
import dev.potion.shared.protocol.SlashCommand
import dev.potion.ui.chat.Composer
import dev.potion.ui.chat.rankCommands
import dev.potion.ui.components.HandleSide
import dev.potion.ui.components.LocalActions
import dev.potion.ui.components.rememberActionRunner
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import dev.potion.ui.components.Suggestion
import dev.potion.ui.components.SuggestionTrigger
import dev.potion.ui.components.applySuggestion
import dev.potion.ui.components.openToken
import androidx.compose.ui.test.hasText
import dev.potion.ui.components.ResizablePane
import dev.potion.ui.components.rememberPaneWidth
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Comentarios con @ a archivos del proyecto y paneles laterales que cambian de ancho. */
@OptIn(ExperimentalTestApi::class)
class CommentAndPaneTest {
    private val at = SuggestionTrigger('@') { emptyList() }
    private val slash = SuggestionTrigger('/', atStart = true) { emptyList() }

    @Test fun losDisparadoresSeDetectanYSeAplican() {
        fun tok(text: String, cursor: Int = text.length) = openToken(TextFieldValue(text, TextRange(cursor)), listOf(at, slash))
        assertEquals("log", tok("ver @log")?.query)
        assertEquals("", tok("@")?.query)
        assertNull(tok("mail@host"), "una @ en mitad de palabra no es mención")
        assertNull(tok("@log y más"))
        assertEquals(slash, tok("/rev")?.trigger)
        assertNull(tok("mira src/a"), "la barra solo abre comandos al principio")
        val t = tok("ver @log hoy", 8)!!
        val v = applySuggestion(TextFieldValue("ver @log hoy", TextRange(8)), t, "docs/login.md")
        assertEquals("ver @docs/login.md  hoy", v.text)
        assertEquals(TextRange(19), v.selection)
        val folder = applySuggestion(TextFieldValue("@sr", TextRange(3)), tok("@sr")!!, "src/")
        assertEquals("@src/", folder.text, "una carpeta deja la búsqueda abierta")
        assertEquals("src/", openToken(folder, listOf(at))?.query)
        assertEquals(listOf("shots/a.png"), mentionedImages("mira @shots/a.png y @docs/x.md, otra vez @shots/a.png"))
        val cmds = listOf(SlashCommand("compact"), SlashCommand("review"), SlashCommand("git:review"))
        assertEquals(listOf("review", "git:review"), rankCommands(cmds, "rev").map { it.name })
    }

    @Test fun elChatSugiereComandosAlEscribirBarra() = runComposeUiTest {
        var sent: String? = null
        val commands = SuggestionTrigger('/', atStart = true) { q ->
            rankCommands(listOf(SlashCommand("compact", "Summarize"), SlashCommand("review", "Review the diff")), q)
                .map { Suggestion(it.name, "/" + it.name, it.description) }
        }
        setContent {
            PotionTheme(dark = true) {
                CompositionLocalProvider(LocalActions provides rememberActionRunner(remember { SnackbarHostState() })) {
                    Composer("Kai", busy = false, enabled = true, placeholder = "Message", onSend = { t, _ -> sent = t }, onInterrupt = {}, triggers = listOf(commands))
                }
            }
        }
        onNodeWithTag("composer").performTextInput("/re")
        waitUntil(timeoutMillis = 2_000) { onAllNodes(hasText("/review")).fetchSemanticsNodes().isNotEmpty() }
        onNodeWithText("Review the diff").assertIsDisplayed()
        onNodeWithTag("composer").performKeyInput { pressKey(Key.Enter) } // elige
        onNodeWithTag("composer").performTextInput("src/a.ts")
        onNodeWithTag("composer").performKeyInput { pressKey(Key.Enter) } // envía
        assertEquals("/review src/a.ts", sent)
    }

    @Test fun comentarConMencionDeArchivoEImagen() = runComposeUiTest {
        var sent: Pair<String, List<String>>? = null
        val card = Card("c1", "/p", "Login", "", status = CardStatus.InProgress, assignees = emptyList(), evidence = emptyList(), verdicts = emptyList(), comments = emptyList(), createdAt = 1, updatedAt = 2)
        setContent {
            PotionTheme(dark = true) {
                CardDetail(
                    card, emptyList<PersonaSummary>(), onClose = {}, onMove = {}, onComment = { t, i -> sent = t to i }, onOpenEvidence = {}, onReview = {},
                    searchFiles = { q -> listOf("docs/login.md", "shots/login.png").filter { q in it } },
                )
            }
        }
        onNodeWithTag("comment_field").performTextInput("Mira @log")
        waitUntil(timeoutMillis = 2_000) { onAllNodes(androidx.compose.ui.test.hasTestTag("suggestions")).fetchSemanticsNodes().isNotEmpty() }
        onNodeWithText("login.md").assertIsDisplayed()
        onNodeWithTag("comment_field").performKeyInput { pressKey(Key.DirectionDown) }
        onNodeWithTag("comment_field").performKeyInput { pressKey(Key.Enter) } // elige login.png
        onNodeWithTag("comment_field").performKeyInput { pressKey(Key.Enter) } // envía
        assertEquals("Mira @shots/login.png" to listOf("shots/login.png"), sent)
    }

    @Test fun elPanelCambiaDeAnchoArrastrandoElAsa() = runComposeUiTest {
        setContent {
            PotionTheme(dark = true) {
                Surface(Modifier.fillMaxSize(), color = Potion.colors.bg) {
                    Row {
                        Box(Modifier.weight(1f))
                        ResizablePane(rememberPaneWidth(400.dp), HandleSide.Start) { Box(Modifier.fillMaxSize().testTag("pane")) }
                    }
                }
            }
        }
        val before = onNodeWithTag("pane").getBoundsInRoot().let { it.right - it.left }
        onNodeWithTag("pane_handle").performMouseInput { moveTo(center); press(); repeat(10) { moveBy(Offset(-15f, 0f)) }; release() }
        val after = onNodeWithTag("pane").getBoundsInRoot().let { it.right - it.left }
        assertTrue(after > before + 50.dp, "arrastrar el asa a la izquierda ensancha el panel derecho ($before → $after)")
    }
}
