package dev.potion.desktop

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performMouseInput
import androidx.compose.ui.test.runComposeUiTest
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.ui.board.BoardQuery
import dev.potion.ui.board.BoardScreen
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test
import kotlin.test.assertEquals

/** Arrastrar una tarjeta a otra columna pide ese movimiento; soltarla en su columna no pide nada. */
@OptIn(ExperimentalTestApi::class)
class BoardDragTest {
    private fun card(id: String, title: String, status: CardStatus) = Card(
        id, "/p", title, "", status = status, assignees = emptyList(), evidence = emptyList(), verdicts = emptyList(),
        comments = emptyList(), createdAt = 1, updatedAt = 1,
    )

    @Test fun arrastrarAOtraColumnaPideElMovimiento() = runComposeUiTest {
        val moves = mutableListOf<Pair<String, CardStatus>>()
        val cards = listOf(card("a", "Ajustes", CardStatus.Ready), card("b", "Login", CardStatus.InProgress))
        setContent {
            PotionTheme(dark = true) {
                BoardScreen(cards, emptyList(), BoardQuery(), {}, null, {}, null, {}, {}, { c, to -> moves += c.id to to }, null, wide = true)
            }
        }
        val tile = onNodeWithText("Ajustes")
        val from = tile.fetchSemanticsNode().boundsInRoot.center
        // El primero es la cabecera de la columna; la tarjeta también lleva su estado en una píldora.
        val target = onAllNodesWithText("In progress")[0].fetchSemanticsNode().boundsInRoot.center + Offset(0f, 40f)

        tile.performMouseInput {
            moveTo(center)
            press()
            moveBy(Offset(20f, 0f))
            moveBy(Offset(-20f, 0f))
            release()
        }
        assertEquals(emptyList(), moves, "soltar en su columna no mueve")

        tile.performMouseInput {
            moveTo(center)
            press()
            repeat(10) { i -> moveTo(center + (target - from) * ((i + 1) / 10f)) }
            release()
        }
        assertEquals(listOf("a" to CardStatus.InProgress), moves)
    }
}
