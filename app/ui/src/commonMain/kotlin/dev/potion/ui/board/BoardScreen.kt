package dev.potion.ui.board

import dev.potion.ui.components.Tone
import dev.potion.ui.components.Banner
import dev.potion.ui.components.EmptyState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.platform.testTag
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.CircleButton
import dev.potion.ui.components.ScreenHeader
import dev.potion.ui.components.SegmentChip
import dev.potion.ui.environment.EnvironmentSelection
import dev.potion.ui.environment.EnvironmentSelector
import dev.potion.ui.environment.cardsInEnvironment
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import dev.potion.ui.theme.monoFamily
import kotlin.math.roundToInt

private const val MIN_COLUMN_WIDTH = 260f
private const val COLUMN_GAP = 12f
private const val MAX_COLUMN_WIDTH = 360f

/** Un movimiento que el hub rechazó: se explica en el tablero, con el código del guardrail. */
data class MoveRejection(val cardTitle: String, val to: CardStatus, val code: String, val message: String)

/** Qué se ve del tablero: el filtro elegido (el environment lo elige [EnvironmentSelection], compartido con la portada). */
data class BoardQuery(val filter: BoardFilter = BoardFilter.All)

@Composable
fun BoardScreen(
    cards: List<Card>,
    personas: List<PersonaSummary>,
    query: BoardQuery,
    onQuery: (BoardQuery) -> Unit,
    rejection: MoveRejection?,
    onDismissRejection: () -> Unit,
    openCardId: String?,
    onOpenCard: (Card) -> Unit,
    onNewCard: () -> Unit,
    onMove: (Card, CardStatus) -> Unit,
    onBack: (() -> Unit)?,
    wide: Boolean,
    modifier: Modifier = Modifier,
    live: BoardLive = BoardLive.None,
    /** Selector de environment; null = sin selector y todas las tarjetas. */
    environments: EnvironmentSelection? = null,
    /** Solo las archivadas (vista «Archived»): el tablero no las lista. */
    archived: List<Card> = emptyList(),
) {
    val shown = environments?.let { cards.cardsInEnvironment(it.selected) } ?: cards
    val drag = rememberCardDrag()
    var status by remember { mutableStateOf<CardStatus?>(null) }
    Column(modifier.fillMaxSize().background(Potion.colors.bg)) {
        BoardHeader(environments, query, onQuery, onNewCard, onBack, filters = true)
        rejection?.let { RejectionBanner(it, onDismissRejection) }
        if (query.filter == BoardFilter.Archived) {
            ArchivedList(archived, onOpenCard, Modifier.weight(1f))
            return@Column
        }
        if (cards.isEmpty()) {
            EmptyState(text = "No cards yet. The coordinator adds them as it splits the work, or create one with New card.")
            return@Column
        }
        if (!wide) {
            if (query.filter == BoardFilter.Archived) {
                ArchivedList(archived, onOpenCard, Modifier.weight(1f))
            } else {
                BoardList(boardColumns(shown, query.filter), status, { status = it }, personas, onOpenCard, Modifier.weight(1f), live)
            }
            return@Column
        }
        var boardOrigin by remember { mutableStateOf(Offset.Zero) }
        Box(Modifier.fillMaxSize().onGloballyPositioned { boardOrigin = it.positionInRoot() }) {
            BoxWithConstraints(Modifier.fillMaxSize().padding(16.dp)) {
                // Responsive: tantas columnas por fila como quepan a su ancho mínimo; las demás bajan a otra fila.
                val columns = boardColumns(shown, query.filter)
                val grid = boardGrid(maxWidth.value, columns.size, MIN_COLUMN_WIDTH, COLUMN_GAP, MAX_COLUMN_WIDTH)
                val colWidth = grid.width.coerceAtLeast(MIN_COLUMN_WIDTH)
                val oneRow = grid.perRow == columns.size
                val compact = colWidth < PIPELINE_FULL_COLUMN
                val horiz = if (colWidth > maxWidth.value) Modifier.horizontalScroll(rememberScrollState()) else Modifier
                Column(
                    (if (oneRow) Modifier.fillMaxSize() else Modifier.fillMaxSize().verticalScroll(rememberScrollState())).then(horiz),
                    verticalArrangement = Arrangement.spacedBy(COLUMN_GAP.dp),
                ) {
                    columns.chunked(grid.perRow).forEach { row ->
                        Row(
                            if (oneRow) Modifier.fillMaxHeight() else Modifier.height(IntrinsicSize.Min),
                            horizontalArrangement = Arrangement.spacedBy(COLUMN_GAP.dp),
                        ) {
                            row.forEach { (status, list) ->
                                BoardColumn(status, list, drag, openCardId, colWidth.dp, scrollCards = oneRow) { card, selected ->
                                    CardTile(card, personas, selected, Modifier.draggableCard(drag, card, afterLongPress = !wide, onMove), live, compact) { onOpenCard(card) }
                                }
                            }
                        }
                    }
                }
            }
            drag.card?.let { card ->
                val at = drag.ghostTopLeft - boardOrigin
                val width = with(LocalDensity.current) { drag.tileSize.width.toDp() }
                CardTile(
                    card, personas, selected = true,
                    Modifier.offset { IntOffset(at.x.roundToInt(), at.y.roundToInt()) }.width(width).shadow(12.dp, PotionShapes.lg).clearAndSetSemantics {},
                    compact = drag.tileSize.width / LocalDensity.current.density < PIPELINE_FULL_COLUMN - 32,
                ) {}
            }
        }
    }
}

@Composable
private fun BoardHeader(environments: EnvironmentSelection?, query: BoardQuery, onQuery: (BoardQuery) -> Unit, onNewCard: () -> Unit, onBack: (() -> Unit)?, filters: Boolean) {
    ScreenHeader("Board", onBack) {
        environments?.let { EnvironmentSelector(it) }
        CircleButton(PotionIcons.Plus, "New card", onNewCard)
    }
    if (filters) Row(
        Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 24.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        BoardFilter.entries.forEach { f -> SegmentChip(f.label, selected = f == query.filter) { onQuery(query.copy(filter = f)) } }
    }
}

/** Vista «Archived»: las archivadas no salen en columnas (archivo-de-tarjetas.md, estados 4-5). */
@Composable
private fun ArchivedList(archived: List<Card>, onOpenCard: (Card) -> Unit, modifier: Modifier = Modifier) {
    if (archived.isEmpty()) {
        EmptyState(text = "No archived cards", modifier = modifier.testTag("archived_empty"))
        return
    }
    Column(modifier.verticalScroll(rememberScrollState()).padding(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        archived.sortedByDescending { it.updatedAt }.forEach { card ->
            Row(
                Modifier.fillMaxWidth().testTag("archived_card_${card.id}")
                    .clickable { onOpenCard(card) }.padding(horizontal = 6.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(card.title, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                Text(card.status.label(), style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted)
            }
        }
    }
}

@Composable
private fun RejectionBanner(r: MoveRejection, onDismiss: () -> Unit) {    Banner(
        Tone.Err, Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp),
        title = "Can't move «${r.cardTitle}» to ${r.to.label()}", text = r.message, onDismiss = onDismiss,
    ) {
        Text("Hub code: ${r.code}", style = MaterialTheme.typography.bodySmall.copy(fontFamily = monoFamily()), color = Potion.colors.muted)
    }
}

@Composable
private fun BoardColumn(
    status: CardStatus,
    cards: List<Card>,
    drag: CardDrag,
    openCardId: String?,
    width: Dp,
    scrollCards: Boolean,
    tile: @Composable (Card, selected: Boolean) -> Unit,
) {
    val c = Potion.colors
    val dropHere = drag.target == status
    Column(
        Modifier.width(width).fillMaxHeight().heightIn(min = 120.dp).dropColumn(drag, status)
            .border(2.dp, if (dropHere) c.fg else Color.Transparent, PotionShapes.lg)
            .padding(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(Modifier.padding(horizontal = 6.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(status.label(), style = MaterialTheme.typography.titleSmall)
            Text("${cards.size}", style = MaterialTheme.typography.bodySmall, color = c.muted, modifier = Modifier.weight(1f))
            status.lockHint()?.let { Icon(PotionIcons.Lock, it, Modifier.size(14.dp), tint = c.muted) }
        }
        Column(if (scrollCards) Modifier.verticalScroll(rememberScrollState()) else Modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            cards.forEach { card -> tile(card, card.id == openCardId) }
        }
    }
}
