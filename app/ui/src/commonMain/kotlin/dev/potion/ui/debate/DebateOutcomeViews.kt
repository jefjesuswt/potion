package dev.potion.ui.debate

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.DebateGoal
import dev.potion.shared.protocol.RiskSeverity
import dev.potion.ui.components.PillSize
import dev.potion.ui.components.SectionLabel
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import dev.potion.ui.theme.Potion

/** El borrador del resultado, en solo lectura, con la forma de su tipo (estado 4 del contrato). */
@Composable
internal fun OutcomeDraftView(goal: DebateGoal, draft: OutcomeDraft) {
    when (draft) {
        is OutcomeDraft.Choose -> {
            val options = (goal as? DebateGoal.Choose)?.options.orEmpty()
            Body("Winner", options.getOrNull(draft.draft.winner) ?: "Option ${draft.draft.winner + 1}", strong = true)
            Bullets("Why", draft.draft.reasons)
            if (draft.draft.rejected.isNotEmpty()) Bullets("Discarded options", draft.draft.rejected.map { "${it.option}: ${it.why}" })
        }
        is OutcomeDraft.Decision -> {
            Text(draft.draft.title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
            Body("Context", draft.draft.context)
            Body("Decision", draft.draft.decision)
            Bullets("Consequences", draft.draft.consequences)
        }
        is OutcomeDraft.Cards -> {
            SectionLabel("${draft.draft.cards.size} cards for the Backlog")
            draft.draft.cards.forEach { card ->
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(card.title, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
                    Text(card.body, style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted)
                }
            }
        }
        is OutcomeDraft.Risks -> {
            SectionLabel("Risks")
            draft.draft.items.forEach { item ->
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Top) {
                    StatusPill(item.severity.label(), item.severity.tone(), size = PillSize.Small)
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(item.risk, style = MaterialTheme.typography.bodyMedium)
                        Text("Mitigation: ${item.mitigation}", style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted)
                    }
                }
            }
            if (draft.draft.openQuestions.isNotEmpty()) Bullets("Open questions", draft.draft.openQuestions)
        }
    }
}

internal fun RiskSeverity.label() = when (this) {
    RiskSeverity.Low -> "Low"
    RiskSeverity.Medium -> "Medium"
    RiskSeverity.High -> "High"
}

private fun RiskSeverity.tone() = when (this) {
    RiskSeverity.Low -> Tone.Neutral
    RiskSeverity.Medium -> Tone.Warn
    RiskSeverity.High -> Tone.Err
}

@Composable
private fun Body(label: String, text: String, strong: Boolean = false) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        SectionLabel(label)
        Text(text, style = MaterialTheme.typography.bodyMedium, fontWeight = if (strong) FontWeight.SemiBold else null)
    }
}

@Composable
private fun Bullets(label: String, items: List<String>) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        SectionLabel(label)
        items.forEach { Text("• $it", style = MaterialTheme.typography.bodyMedium) }
    }
}
