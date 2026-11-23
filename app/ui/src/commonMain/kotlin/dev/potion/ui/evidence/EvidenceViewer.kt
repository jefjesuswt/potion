package dev.potion.ui.evidence

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.potion.shared.data.EvidenceRepository
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.VerdictValue
import dev.potion.ui.board.EvidenceRow
import dev.potion.ui.board.SectionTitle
import dev.potion.ui.board.VerdictChip
import dev.potion.ui.board.actorName
import dev.potion.ui.board.ago
import dev.potion.ui.board.label
import dev.potion.ui.board.projectName
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import kotlin.time.Clock

/**
 * Visor de la evidencia de una tarjeta (prototipo: desktop-evidencia): el archivo elegido a la
 * izquierda y, al lado, el último veredicto, qué falta para avanzar y los demás archivos.
 * En el móvil, todo en una columna.
 */
@Composable
fun EvidenceViewer(
    card: Card,
    selectedId: String,
    personas: List<PersonaSummary>,
    repo: EvidenceRepository,
    wide: Boolean,
    onSelect: (String) -> Unit,
    onBack: () -> Unit,
) {
    val ev = card.evidence.firstOrNull { it.id == selectedId } ?: card.evidence.firstOrNull()
    Column(Modifier.fillMaxSize().background(Potion.colors.bg)) {
        Row(Modifier.fillMaxWidth().background(Potion.colors.surface).padding(horizontal = 8.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onBack) { Icon(PotionIcons.Back, "Back to the card", Modifier.size(20.dp)) }
            Column(Modifier.weight(1f)) {
                Text(card.title, style = MaterialTheme.typography.titleSmall, maxLines = 1)
                Text(
                    listOfNotNull(card.id.take(8), card.status.label(), projectName(card.projectDir), card.feature?.let { "feature $it" }).joinToString(" · "),
                    style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted, maxLines = 1,
                )
            }
        }
        HorizontalDivider(color = Potion.colors.border)
        if (ev == null) {
            Text("This card has no evidence.", Modifier.padding(24.dp), color = Potion.colors.muted)
            return@Column
        }
        if (wide) {
            Row(Modifier.fillMaxSize()) {
                EvidenceContent(card.id, ev, repo, Modifier.weight(1f).fillMaxHeight().padding(20.dp))
                VerticalDivider(color = Potion.colors.border)
                Column(Modifier.width(380.dp).fillMaxHeight().background(Potion.colors.surface).verticalScroll(rememberScrollState()).padding(20.dp)) {
                    SidePanel(card, ev.id, personas, onSelect)
                }
            }
        } else {
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                EvidenceContent(card.id, ev, repo, Modifier.fillMaxWidth().height(440.dp))
                SidePanel(card, ev.id, personas, onSelect)
            }
        }
    }
}

@Composable
private fun SidePanel(card: Card, selectedId: String, personas: List<PersonaSummary>, onSelect: (String) -> Unit) {
    val c = Potion.colors
    val now = Clock.System.now().toEpochMilliseconds()
    Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
        card.verdicts.lastOrNull()?.let { v ->
            SectionTitle("Verdict") {
                val bg = when (v.verdict) { VerdictValue.PASS -> c.okBg; VerdictValue.FAIL -> c.errBg; VerdictValue.BLOCKED -> c.warnBg }
                Column(Modifier.fillMaxWidth().background(bg, PotionShapes.lg).padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    VerdictChip(v.verdict)
                    Text(v.reason, style = MaterialTheme.typography.bodyLarge)
                    Text(
                        "${actorName(v.by, personas)} · ${ago(v.createdAt, now)}" + if (v.evidenceIds.isEmpty()) "" else " · based on ${v.evidenceIds.size} file(s)",
                        style = MaterialTheme.typography.bodySmall, color = c.muted,
                    )
                }
            }
        }
        nextStep(card)?.let { SectionTitle("What it takes to move on") { Text(it, style = MaterialTheme.typography.bodyMedium, color = c.muted) } }
        SectionTitle("Files · ${card.evidence.size}") {
            card.evidence.forEach { e -> EvidenceRow(e, personas, now, selected = e.id == selectedId) { onSelect(e.id) } }
        }
    }
}

/** Qué pide el guardrail del hub para la siguiente columna (SPEC §11). */
private fun nextStep(card: Card): String? = when (card.status) {
    CardStatus.InProgress, CardStatus.Review ->
        "A PASS from a session other than the author" + (card.ownerSessionId?.let { " ($it)" } ?: "") + ", with at least one piece of evidence."
    CardStatus.Verified -> "Your confirmation to move it to Done."
    CardStatus.Blocked -> card.blockedReason?.let { "Unblock it: $it" }
    else -> null
}
