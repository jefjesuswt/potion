package dev.potion.ui.debate

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.components.IconAction
import dev.potion.ui.components.LabeledField
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.SectionLabel
import dev.potion.ui.components.SegmentChip
import dev.potion.ui.components.SegmentStyle
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.PersonaMascot

/** Qué tiene que salir del debate: el tipo, la pregunta y, al elegir entre opciones, las opciones (estado 1). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun GoalFields(form: NewDebateForm, onChange: (NewDebateForm) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        SectionLabel("What should come out of it")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            GoalKind.entries.forEach { k ->
                SegmentChip(k.label, form.kind == k, Modifier.testTag(k.tag), style = SegmentStyle.Outline) { onChange(form.copy(kind = k)) }
            }
        }
        LabeledField(
            "Question", form.question, "What should come out of this?", lines = 2,
            fieldModifier = Modifier.testTag("debate_goal_question"),
        ) { onChange(form.copy(question = it)) }
        if (form.kind == GoalKind.Choose) {
            form.options.forEachIndexed { i, option ->
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    LabeledField(
                        null, option, "Option ${i + 1}", modifier = Modifier.weight(1f),
                        fieldModifier = Modifier.testTag("debate_option_$i"),
                    ) { onChange(form.withOption(i, it)) }
                    if (form.options.size > MIN_OPTIONS) {
                        IconAction(PotionIcons.Close, "Remove option ${i + 1}", { onChange(form.removeOption(i)) }, Modifier.testTag("debate_option_remove_$i"))
                    }
                }
            }
            if (form.options.size < MAX_OPTIONS) {
                SecondaryPill("Add option", { onChange(form.addOption()) }, Modifier.testTag("debate_option_add"))
            }
        }
    }
}

/** Quién redacta el resultado cuando en el grupo no hay coordinador (por defecto, quien habla primero). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ModeratorField(picked: List<PersonaSummary>, moderatorId: String?, onPick: (String) -> Unit) {
    val current = moderatorId?.takeIf { id -> picked.any { it.id == id } } ?: picked.firstOrNull()?.id
    Column(Modifier.testTag("debate_moderator"), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        SectionLabel("Moderator · drafts the result")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            picked.forEach { p ->
                val look = PersonaLooks.of(p)
                SegmentChip(
                    p.name, current == p.id, Modifier.testTag("debate_moderator_${p.id}"), style = SegmentStyle.Outline,
                    leading = { PersonaMascot(look, MascotState.Idle, 20.dp, primary = look.primary) },
                ) { onPick(p.id) }
            }
        }
    }
}
