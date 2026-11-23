package dev.potion.ui.board

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.SegmentChip
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import dev.potion.ui.theme.monoFamily

/** Un movimiento que el hub rechazó: se explica en el tablero, con el código del guardrail. */
data class MoveRejection(val cardTitle: String, val to: CardStatus, val code: String, val message: String)

/** Qué se ve del tablero: proyecto y filtro elegidos. */
data class BoardQuery(val projectDir: String? = null, val filter: BoardFilter = BoardFilter.All)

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
    onBack: (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    Column(modifier.fillMaxSize().background(Potion.colors.surface)) {
        BoardHeader(projectsOf(cards), query, onQuery, onNewCard, onBack)
        HorizontalDivider(color = Potion.colors.border)
        rejection?.let { RejectionBanner(it, onDismissRejection) }
        if (cards.isEmpty()) {
            Box(Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
                Text(
                    "No cards yet. The coordinator adds them as it splits the work, or create one with New card.",
                    style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted,
                )
            }
            return@Column
        }
        Row(
            Modifier.fillMaxSize().horizontalScroll(rememberScrollState()).padding(16.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            boardColumns(cards, query.projectDir, query.filter).forEach { (status, list) ->
                BoardColumn(status, list, personas, openCardId, onOpenCard)
            }
        }
    }
}

@Composable
private fun BoardHeader(projects: List<String>, query: BoardQuery, onQuery: (BoardQuery) -> Unit, onNewCard: () -> Unit, onBack: (() -> Unit)?) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            onBack?.let { IconButton(it) { Icon(PotionIcons.Back, "Back", Modifier.size(20.dp)) } }
            Text("Board", style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(start = if (onBack == null) 8.dp else 0.dp))
            ProjectPicker(projects, query.projectDir) { onQuery(query.copy(projectDir = it)) }
            Box(Modifier.weight(1f))
            PrimaryPill("New card", onNewCard)
        }
        Row(
            Modifier.horizontalScroll(rememberScrollState()).padding(start = 8.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            BoardFilter.entries.forEach { f -> SegmentChip(f.label, selected = f == query.filter) { onQuery(query.copy(filter = f)) } }
            Text(
                "The hub enforces the moves between columns", style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted,
                modifier = Modifier.padding(start = 12.dp),
            )
        }
    }
}

@Composable
private fun ProjectPicker(projects: List<String>, selected: String?, onSelect: (String?) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        TextButton({ open = true }) {
            Text(selected?.let(::projectName) ?: "All projects", maxLines = 1)
            Icon(PotionIcons.ChevronDown, null, Modifier.padding(start = 4.dp).size(14.dp))
        }
        DropdownMenu(open, { open = false }) {
            DropdownMenuItem({ Text("All projects") }, { onSelect(null); open = false })
            projects.forEach { p -> DropdownMenuItem({ Text(projectName(p)) }, { onSelect(p); open = false }) }
        }
    }
}

@Composable
private fun RejectionBanner(r: MoveRejection, onDismiss: () -> Unit) {
    val c = Potion.colors
    Row(
        Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 12.dp).background(c.errBg, PotionShapes.md).padding(start = 14.dp, top = 10.dp, bottom = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text("Can't move «${r.cardTitle}» to ${r.to.label()}", style = MaterialTheme.typography.titleSmall, color = c.err)
            Text(r.message, style = MaterialTheme.typography.bodyMedium)
            Text("Hub code: ${r.code}", style = MaterialTheme.typography.bodySmall.copy(fontFamily = monoFamily()), color = c.muted)
        }
        IconButton(onDismiss) { Icon(PotionIcons.Close, "Dismiss", Modifier.size(18.dp)) }
    }
}

@Composable
private fun BoardColumn(status: CardStatus, cards: List<Card>, personas: List<PersonaSummary>, openCardId: String?, onOpenCard: (Card) -> Unit) {
    val c = Potion.colors
    Column(
        Modifier.width(232.dp).fillMaxHeight().background(c.bg, PotionShapes.lg).padding(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(Modifier.padding(horizontal = 6.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(status.label(), style = MaterialTheme.typography.titleSmall)
            Text("${cards.size}", style = MaterialTheme.typography.bodySmall, color = c.muted, modifier = Modifier.weight(1f))
            status.lockHint()?.let { Icon(PotionIcons.Lock, it, Modifier.size(14.dp), tint = c.muted) }
        }
        Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            cards.forEach { card -> CardTile(card, personas, selected = card.id == openCardId) { onOpenCard(card) } }
        }
    }
}

@Composable
private fun CardTile(card: Card, personas: List<PersonaSummary>, selected: Boolean, onClick: () -> Unit) {
    val c = Potion.colors
    Column(
        Modifier.fillMaxWidth()
            .background(c.surface, PotionShapes.md)
            .border(if (selected) 2.dp else 1.dp, if (selected) c.fg else c.border, PotionShapes.md)
            .clickable(role = Role.Button, onClickLabel = "Open ${card.title}", onClick = onClick)
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(card.title, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold), maxLines = 3, overflow = TextOverflow.Ellipsis)
        card.blockedReason?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.err, maxLines = 3, overflow = TextOverflow.Ellipsis) }
        val last = card.verdicts.lastOrNull()
        if (last != null || card.evidence.isNotEmpty() || card.feature != null) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                last?.let { VerdictChip(it.verdict) }
                if (card.evidence.isNotEmpty()) Tag("${card.evidence.size} evidence")
                card.feature?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 1) }
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically) { Assignees(card.assignees, personas) }
            Text(card.id.take(8), style = MaterialTheme.typography.labelSmall, color = c.muted, maxLines = 1)
        }
    }
}
