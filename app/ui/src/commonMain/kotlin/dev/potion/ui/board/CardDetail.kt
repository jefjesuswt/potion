package dev.potion.ui.board

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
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
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.Evidence
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.Verdict
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import dev.potion.ui.theme.monoFamily
import kotlin.time.Clock

/** Detalle de una tarjeta: en escritorio, cajón a la derecha del tablero; en el móvil, pantalla completa. */
@Composable
fun CardDetail(
    card: Card,
    personas: List<PersonaSummary>,
    onClose: () -> Unit,
    onMove: (CardStatus) -> Unit,
    onComment: (String) -> Unit,
    onOpenEvidence: (Evidence) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = Potion.colors
    val now = Clock.System.now().toEpochMilliseconds()
    Column(modifier.fillMaxSize().background(c.surface)) {
        Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 8.dp, top = 12.dp, bottom = 12.dp), verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f)) {
                Text("${card.id.take(8)} · ${projectName(card.projectDir)}", style = MaterialTheme.typography.bodySmall, color = c.muted)
                Text(card.title, style = MaterialTheme.typography.titleLarge)
            }
            IconButton(onClose) { Icon(PotionIcons.Close, "Close card", Modifier.size(20.dp)) }
        }
        HorizontalDivider(color = c.border)
        Column(
            Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            if (card.body.isNotBlank()) Text(card.body, style = MaterialTheme.typography.bodyMedium)
            Facts(card, personas)
            MoveMenu(card.status, onMove)
            SectionTitle("Verdict history") {
                if (card.verdicts.isEmpty()) Muted("No verdicts yet.")
                card.verdicts.forEach { VerdictRow(it, personas, now) }
            }
            SectionTitle("Evidence · ${card.evidence.size}") {
                if (card.evidence.isEmpty()) Muted("No evidence. Verified needs some.")
                card.evidence.forEach { EvidenceRow(it, personas, now) { onOpenEvidence(it) } }
            }
            SectionTitle("Comments") {
                if (card.comments.isEmpty()) Muted("No comments.")
                card.comments.forEach { cm -> Note("${actorName(cm.by, personas)} · ${ago(cm.createdAt, now)}", cm.text) }
                CommentBox(onComment)
            }
        }
    }
}

@Composable
private fun Facts(card: Card, personas: List<PersonaSummary>) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Fact("Column") { Tag(card.status.label()) }
        Fact("Feature") { Mono(card.feature ?: "—") }
        Fact("Assigned to") { Row(verticalAlignment = Alignment.CenterVertically) { Assignees(card.assignees, personas) } }
        Fact("Author session") { Mono(card.ownerSessionId ?: "—") }
    }
}

@Composable
private fun Fact(label: String, value: @Composable () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(label, style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted, modifier = Modifier.width(110.dp))
        value()
    }
}

/** El hub decide si el movimiento vale; si no, el tablero muestra por qué. */
@Composable
private fun MoveMenu(current: CardStatus, onMove: (CardStatus) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        SecondaryPill("Move to…", { open = true })
        DropdownMenu(open, { open = false }) {
            CardStatus.entries.filter { it != current }.forEach { s ->
                DropdownMenuItem(
                    { Text(s.label()) }, { open = false; onMove(s) },
                    trailingIcon = s.lockHint()?.let { hint -> { Icon(PotionIcons.Lock, hint, Modifier.size(14.dp)) } },
                )
            }
        }
    }
}

@Composable
private fun VerdictRow(v: Verdict, personas: List<PersonaSummary>, now: Long) {
    val by = actorName(v.by, personas) + ((v.by as? dev.potion.shared.protocol.Actor.Session)?.let { " · ${it.sessionId}" } ?: "")
    Column(
        Modifier.fillMaxWidth().background(Potion.colors.bg, PotionShapes.sm).padding(horizontal = 12.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            VerdictChip(v.verdict)
            Text("$by · ${ago(v.createdAt, now)}", style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Text(v.reason, style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
fun EvidenceRow(e: Evidence, personas: List<PersonaSummary>, now: Long, selected: Boolean = false, onClick: () -> Unit) {
    val c = Potion.colors
    Row(
        Modifier.fillMaxWidth().background(if (selected) c.surface3 else c.bg, PotionShapes.sm)
            .clickable(role = Role.Button, onClickLabel = "Open ${e.fileName}", onClick = onClick).padding(8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(Modifier.size(36.dp).background(c.surface, PotionShapes.xs), contentAlignment = Alignment.Center) {
            Icon(evidenceIcon(e), null, Modifier.size(18.dp), tint = c.muted)
        }
        Column(Modifier.weight(1f)) {
            Text(e.fileName, style = MaterialTheme.typography.bodyMedium.copy(fontFamily = monoFamily()), maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("${e.kind.name.lowercase()} · ${actorName(e.addedBy, personas)} · ${ago(e.addedAt, now)}", style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 1)
        }
    }
}

fun evidenceIcon(e: Evidence): ImageVector = when (evidenceView(e.fileName)) {
    EvidenceView.Image -> PotionIcons.Image
    EvidenceView.Video -> PotionIcons.Video
    EvidenceView.Table, EvidenceView.Text, EvidenceView.External -> PotionIcons.File
}

@Composable
private fun CommentBox(onSend: (String) -> Unit) {
    var text by remember { mutableStateOf("") }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedTextField(text, { text = it }, placeholder = { Text("Add a comment") }, modifier = Modifier.weight(1f), maxLines = 4)
        SecondaryPill("Send", { onSend(text.trim()); text = "" }, enabled = text.isNotBlank())
    }
}

@Composable
private fun Note(header: String, text: String) {
    Column(Modifier.fillMaxWidth().background(Potion.colors.bg, PotionShapes.sm).padding(horizontal = 12.dp, vertical = 10.dp)) {
        Text(header, style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted)
        Text(text, style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable private fun Muted(text: String) = Text(text, style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted)

@Composable private fun Mono(text: String) = Text(text, style = MaterialTheme.typography.bodySmall.copy(fontFamily = monoFamily()))
