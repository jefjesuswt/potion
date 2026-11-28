package dev.potion.ui.board

import androidx.compose.foundation.layout.PaddingValues
import dev.potion.ui.components.InsetCard
import dev.potion.ui.components.EmptyHint
import dev.potion.ui.components.CircleBadge
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.Evidence
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.components.GroupCard
import dev.potion.ui.components.SectionLabel
import dev.potion.ui.theme.Potion

/** Build → Verify → Review → Done, con el historial de intentos debajo. */
@Composable
internal fun FeedbackLoopCard(card: Card, personas: List<PersonaSummary>) {
    val c = Potion.colors
    GroupCard {
        SectionLabel("Feedback loop")
        Row(Modifier.fillMaxWidth()) {
            loopSteps(card).forEachIndexed { i, step ->
                val (bg, fg) = step.state.colors()
                val mark = when (step.state) {
                    StepState.Done -> "✓"
                    StepState.Failed -> "✕"
                    else -> "${i + 1}"
                }
                Column(
                    Modifier.weight(1f).semantics(mergeDescendants = true) { contentDescription = "${step.stage.label}: ${step.state.name.lowercase()}" },
                    horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    CircleBadge(mark, bg, fg, size = 32.dp)
                    Text(step.stage.label, style = MaterialTheme.typography.labelMedium, color = c.muted)
                }
            }
        }
        Text(
            attemptHistory(card, personas) ?: "No verdict yet. Another session reviews the evidence and gives PASS or FAIL.",
            style = MaterialTheme.typography.bodySmall, color = c.muted,
        )
    }
}

/**
 * El feature map de la tarjeta y cómo se comprobó (por tipo de evidencia).
 * ponytail: los estados del feature map aún no viajan en el protocolo; se listan los tipos de evidencia. Añadir estados cuando el hub lea el archivo.
 */
@Composable
internal fun FeatureMapCard(card: Card) {
    val c = Potion.colors
    GroupCard {
        Row(verticalAlignment = Alignment.CenterVertically) {
            SectionLabel("Feature map", Modifier.weight(1f))
            Text(card.feature ?: "none", style = MaterialTheme.typography.bodySmall, color = if (card.feature != null) c.info else c.muted)
        }
        val byKind = card.evidence.groupBy { it.kind }
        if (byKind.isEmpty()) EmptyHint("Nothing verified yet.")
        byKind.forEach { (kind, list) ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                CircleBadge("✓", c.okBg, c.ok)
                Text(list.joinToString { it.fileName }, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(kind.name.lowercase(), style = MaterialTheme.typography.bodySmall, color = c.muted)
            }
        }
    }
}

/** La evidencia en rejilla de tres: tipo y nombre; tocar abre el visor. */
@Composable
internal fun EvidenceGrid(evidence: List<Evidence>, onOpen: (Evidence) -> Unit) {
    val c = Potion.colors
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        SectionLabel("Evidence · ${evidence.size}", Modifier.padding(start = 4.dp))
        if (evidence.isEmpty()) EmptyHint("No evidence. Verified needs some.")
        evidence.chunked(3).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { e ->
                    InsetCard(
                        Modifier.weight(1f).height(96.dp), padding = PaddingValues(8.dp), spacing = 2.dp,
                        onClickLabel = "Open ${e.fileName}", onClick = { onOpen(e) },
                    ) {
                        Icon(evidenceIcon(e), null, Modifier.size(18.dp), tint = c.muted)
                        Spacer(Modifier.weight(1f))
                        Text(e.kind.name.lowercase(), style = MaterialTheme.typography.labelSmall, color = c.muted)
                        Text(e.fileName, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
                repeat(3 - row.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}
