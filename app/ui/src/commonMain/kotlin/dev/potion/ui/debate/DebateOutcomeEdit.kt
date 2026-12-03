package dev.potion.ui.debate

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.DebateGoal
import dev.potion.shared.protocol.RiskSeverity
import dev.potion.ui.components.Banner
import dev.potion.ui.components.LabeledField
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.SectionLabel
import dev.potion.ui.components.SegmentChip
import dev.potion.ui.components.SegmentStyle
import dev.potion.ui.components.Tone

/** Una línea por elemento (motivos, consecuencias, preguntas abiertas): vacías fuera. */
internal fun linesOf(text: String): List<String> = text.lines().map { it.trim() }.filter { it.isNotEmpty() }

/** Un campo de «uno por línea»: guarda el texto tal cual se escribe (con su salto de línea a medias) y da la lista. */
@Composable
private fun LinesField(label: String, initial: List<String>, onChange: (List<String>) -> Unit) {
    var raw by remember { mutableStateOf(initial.joinToString("\n")) }
    LabeledField(label, raw, lines = 4) { raw = it; onChange(linesOf(it)) }
}

/**
 * Editar el borrador antes de aprobarlo (estado 5). «Save» lo manda al hub, que lo valida;
 * si no vale, su error se queda aquí, junto a los campos.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun OutcomeEditor(goal: DebateGoal, initial: OutcomeDraft, error: String?, onSave: (OutcomeDraft) -> Unit, onCancel: () -> Unit) {
    var draft by remember(initial) { mutableStateOf(initial) }
    Column(Modifier.testTag("debate_outcome_editor"), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        when (val d = draft) {
            is OutcomeDraft.Choose -> {
                val options = (goal as? DebateGoal.Choose)?.options.orEmpty()
                SectionLabel("Winner")
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    options.forEachIndexed { i, o ->
                        SegmentChip(o, d.draft.winner == i, Modifier.testTag("debate_outcome_winner_$i"), style = SegmentStyle.Outline) {
                            draft = OutcomeDraft.Choose(d.draft.copy(winner = i))
                        }
                    }
                }
                LinesField("Why (one per line)", d.draft.reasons) {
                    draft = OutcomeDraft.Choose(d.draft.copy(reasons = it))
                }
            }
            is OutcomeDraft.Decision -> {
                LabeledField("Title", d.draft.title, fieldModifier = Modifier.testTag("debate_outcome_title")) { draft = OutcomeDraft.Decision(d.draft.copy(title = it)) }
                LabeledField("Context", d.draft.context, lines = 4) { draft = OutcomeDraft.Decision(d.draft.copy(context = it)) }
                LabeledField("Decision", d.draft.decision, lines = 4) { draft = OutcomeDraft.Decision(d.draft.copy(decision = it)) }
                LinesField("Consequences (one per line)", d.draft.consequences) {
                    draft = OutcomeDraft.Decision(d.draft.copy(consequences = it))
                }
            }
            is OutcomeDraft.Cards -> d.draft.cards.forEachIndexed { i, card ->
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    LabeledField("Card ${i + 1}", card.title, fieldModifier = Modifier.testTag("debate_outcome_card_$i")) { t ->
                        draft = OutcomeDraft.Cards(d.draft.copy(cards = d.draft.cards.mapIndexed { j, c -> if (j == i) c.copy(title = t) else c }))
                    }
                    LabeledField(null, card.body, lines = 3) { b ->
                        draft = OutcomeDraft.Cards(d.draft.copy(cards = d.draft.cards.mapIndexed { j, c -> if (j == i) c.copy(body = b) else c }))
                    }
                }
            }
            is OutcomeDraft.Risks -> {
                d.draft.items.forEachIndexed { i, item ->
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        LabeledField("Risk ${i + 1}", item.risk) { r -> draft = OutcomeDraft.Risks(d.draft.copy(items = d.draft.items.mapIndexed { j, x -> if (j == i) x.copy(risk = r) else x })) }
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            RiskSeverity.entries.forEach { s ->
                                SegmentChip(s.label(), item.severity == s, style = SegmentStyle.Outline) {
                                    draft = OutcomeDraft.Risks(d.draft.copy(items = d.draft.items.mapIndexed { j, x -> if (j == i) x.copy(severity = s) else x }))
                                }
                            }
                        }
                        LabeledField(null, item.mitigation, "Mitigation") { m -> draft = OutcomeDraft.Risks(d.draft.copy(items = d.draft.items.mapIndexed { j, x -> if (j == i) x.copy(mitigation = m) else x })) }
                    }
                }
                LinesField("Open questions (one per line)", d.draft.openQuestions) {
                    draft = OutcomeDraft.Risks(d.draft.copy(openQuestions = it))
                }
            }
        }
        error?.let { Banner(Tone.Err, Modifier.testTag("debate_outcome_error"), text = it, compact = true) }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            PrimaryPill("Save", { onSave(draft) }, Modifier.testTag("debate_outcome_save"))
            SecondaryPill("Cancel", onCancel, Modifier.testTag("debate_outcome_cancel"))
        }
    }
}
