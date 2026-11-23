package dev.potion.ui.board

import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.unit.IntSize
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus

/**
 * Arrastrar una tarjeta a otra columna. Cada columna dice dónde está; al soltar, el destino es la
 * columna bajo el puntero. Soltar solo pide el movimiento: las reglas siguen siendo del hub.
 * Lo que se ve moverse es una copia en una capa sobre el tablero ([ghostTopLeft]): la tarjeta
 * original no puede salir de su columna, que la recorta al hacer scroll.
 */
class CardDrag {
    var card by mutableStateOf<Card?>(null)
        private set
    var delta by mutableStateOf(Offset.Zero)
        private set
    /** Tamaño de la tarjeta, en px, para pintar la copia igual. */
    var tileSize by mutableStateOf(IntSize.Zero)
        private set
    private var origin = Offset.Zero
    private var tileTopLeft = Offset.Zero
    private val columns = mutableStateMapOf<CardStatus, Rect>()

    /** La columna donde caería la tarjeta, si no es la suya. */
    val target: CardStatus?
        get() = card?.let { c -> columns.entries.firstOrNull { it.value.contains(origin + delta) }?.key?.takeIf { it != c.status } }

    fun place(status: CardStatus, bounds: Rect) {
        columns[status] = bounds
    }

    /** Esquina de la copia, en coordenadas de la raíz. */
    val ghostTopLeft: Offset get() = tileTopLeft + delta

    fun start(card: Card, tileTopLeft: Offset, tileSize: IntSize, pointerInTile: Offset) {
        this.card = card
        this.tileTopLeft = tileTopLeft
        this.tileSize = tileSize
        origin = tileTopLeft + pointerInTile
        delta = Offset.Zero
    }

    fun by(amount: Offset) {
        delta += amount
    }

    /** Suelta la tarjeta: devuelve el movimiento pedido, o null si cayó en su columna o fuera. */
    fun drop(): Pair<Card, CardStatus>? {
        val move = card?.let { c -> target?.let { c to it } }
        cancel()
        return move
    }

    fun cancel() {
        card = null
        delta = Offset.Zero
    }
}

@Composable
fun rememberCardDrag(): CardDrag = remember { CardDrag() }

/** La columna registra sus límites para recibir tarjetas. */
fun Modifier.dropColumn(drag: CardDrag, status: CardStatus): Modifier = onGloballyPositioned { drag.place(status, it.boundsInRoot()) }

/**
 * La tarjeta se puede arrastrar. En el móvil hace falta pulsar un momento ([afterLongPress]) para no
 * pelear con el scroll del tablero; en escritorio se arrastra directamente con el ratón.
 */
@Composable
fun Modifier.draggableCard(drag: CardDrag, card: Card, afterLongPress: Boolean, onDrop: (Card, CardStatus) -> Unit): Modifier {
    val current by rememberUpdatedState(card)
    val drop by rememberUpdatedState(onDrop)
    var tile by remember { mutableStateOf<LayoutCoordinates?>(null) }
    val dragging = drag.card?.id == card.id
    return this
        .onGloballyPositioned { tile = it }
        .graphicsLayer { alpha = if (dragging) 0.35f else 1f }
        .pointerInput(card.id, afterLongPress) {
            val onStart = { at: Offset -> tile?.let { drag.start(current, it.positionInRoot(), it.size, at) } ?: Unit }
            val onEnd = { drag.drop()?.let { (c, to) -> drop(c, to) } ?: Unit }
            if (afterLongPress) {
                detectDragGesturesAfterLongPress(onStart, onEnd, drag::cancel) { change, amount -> change.consume(); drag.by(amount) }
            } else {
                detectDragGestures(onStart, onEnd, drag::cancel) { change, amount -> change.consume(); drag.by(amount) }
            }
        }
}
