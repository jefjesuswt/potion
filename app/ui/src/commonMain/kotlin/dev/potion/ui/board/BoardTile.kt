package dev.potion.ui.board

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.components.PillSize
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.SegmentChip
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import dev.potion.ui.components.breathingBorder
import dev.potion.ui.persona.toMascot
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

fun CardStatus.tone(): Tone = when (this) {
    CardStatus.Verified, CardStatus.Done -> Tone.Ok
    CardStatus.Review -> Tone.Info
    CardStatus.Blocked -> Tone.Warn
    else -> Tone.Neutral
}

/**
 * Lo vivo que el tile necesita del resto de la app: las sesiones (estado de la mascota y actividad
 * de cada paso), permisos/preguntas pendientes («te necesita») y abrir el chat.
 */
class BoardLive(
    val sessions: List<SessionSummary> = emptyList(),
    val pendingPermissionSessionIds: Set<String> = emptySet(),
    val pendingQuestionSessionIds: Set<String> = emptySet(),
    val onOpenSession: (String) -> Unit = {},
) {
    fun owner(card: Card): SessionSummary? = card.ownerSessionId?.let { id -> sessions.firstOrNull { it.id == id } }

    companion object {
        val None = BoardLive()
    }
}

/** Sin pipeline que enseñar: la tarjeta aún no se ha empezado ni ha fallado nunca. */
/** Backlog sin empezar: sin tira. Ready sí la lleva, con Build «preparado» (pulso). */
private fun Card.notStarted() = status == CardStatus.Backlog && retries(this) == 0

/**
 * Tarjeta del tablero: título y estado, aviso si te necesita, feature map, tira del pipeline
 * (Build abre el chat del owner; el resto, el detalle), owner con mascota en vivo y resumen del loop.
 */
@Composable
internal fun CardTile(
    card: Card,
    personas: List<PersonaSummary>,
    selected: Boolean,
    modifier: Modifier,
    live: BoardLive = BoardLive.None,
    compact: Boolean = false,
    onClick: () -> Unit,
) {
    val c = Potion.colors
    val needsYou = cardNeedsYou(card, live.sessions, live.pendingPermissionSessionIds, live.pendingQuestionSessionIds)
    Column(
        modifier
            .fillMaxWidth()
            .breathingBorder(active = needsYou != null && !selected, color = c.warn, cornerRadius = 20.dp)
            .clip(PotionShapes.lg)
            .background(c.surface)
            .border(2.dp, if (selected) c.fg else Color.Transparent, PotionShapes.lg)
            .clickable(role = Role.Button, onClickLabel = "Open ${card.title}", onClick = onClick)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(card.title, Modifier.weight(1f), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, maxLines = 3, overflow = TextOverflow.Ellipsis)
            StatusPill(card.status.label(), card.status.tone())
        }
        needsYou?.let { reason ->
            StatusPill(reason.label, Tone.Warn, Modifier.testTag("card_needs_you"), size = PillSize.Small)
        }
        card.feature?.let { f ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Icon(PotionIcons.Map, "Feature map", Modifier.size(14.dp), tint = c.muted)
                Text(f, style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        val owner = live.owner(card)
        if (!card.notStarted()) {
            PipelineStrip(
                card,
                onNode = { node -> if (node == PipeNode.Build && owner != null) live.onOpenSession(owner.id) else onClick() },
                compact = compact,
                sessions = live.sessions,
            )
        }
        card.gateRun?.let { run ->
            Text(gateSummary(run, card.gateFailures), style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            val ids = (card.assignees + listOfNotNull(owner?.personaId)).distinct()
            val states = owner?.let { mapOf(it.personaId to it.state.toMascot()) }.orEmpty()
            if (ids.isNotEmpty()) Assignees(ids, personas, showNames = false, states = states)
            Text(
                loopSummary(card, personas),
                style = MaterialTheme.typography.bodySmall,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                textAlign = if (ids.isNotEmpty()) TextAlign.End else TextAlign.Start,
                color = if (card.blockedReason != null) c.warn else c.muted,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

/** El tablero en el móvil: pestañas por columna (con cuántas hay) y las tarjetas en lista. */
@Composable
internal fun BoardList(
    columns: List<Pair<CardStatus, List<Card>>>,
    status: CardStatus?,
    onStatus: (CardStatus?) -> Unit,
    personas: List<PersonaSummary>,
    onOpenCard: (Card) -> Unit,
    modifier: Modifier = Modifier,
    live: BoardLive = BoardLive.None,
) {
    val all = columns.flatMap { it.second }
    Column(modifier) {
        Row(
            Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            SegmentChip("All ${all.size}", status == null) { onStatus(null) }
            columns.filter { it.second.isNotEmpty() }.forEach { (s, list) -> SegmentChip("${s.label()} ${list.size}", s == status) { onStatus(s) } }
        }
        val shown = if (status == null) all.sortedByDescending { it.updatedAt } else columns.firstOrNull { it.first == status }?.second.orEmpty()
        BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()) {
            // En móviles muy estrechos (< 360dp), tira compacta para que ningún nombre se parta ni se salga.
            val compact = maxWidth < 360.dp
            LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(shown, key = { it.id }) { card ->
                    CardTile(card, personas, selected = false, modifier = Modifier, live = live, compact = compact) { onOpenCard(card) }
                }
            }
        }
    }
}
