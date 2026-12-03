package dev.potion.ui.debate

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import dev.potion.shared.data.EnvironmentRepository
import dev.potion.shared.protocol.DebateStartPayload
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.components.BottomAction
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.components.CircleBadge
import dev.potion.ui.components.LabeledField
import dev.potion.ui.components.PotionSheet
import dev.potion.ui.components.SegmentChip
import dev.potion.ui.components.SegmentStyle
import dev.potion.ui.components.SheetHeader
import dev.potion.ui.components.SectionLabel
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.environment.Environment
import dev.potion.ui.environment.EnvironmentPicker
import dev.potion.ui.theme.Potion

/** Formulario para abrir un debate con objetivo: sirve en el panel derecho de escritorio y en la hoja móvil. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun NewDebateContent(
    personas: List<PersonaSummary>,
    recentFolders: List<String>,
    environments: EnvironmentRepository,
    onStart: (DebateStartPayload) -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var form by remember { mutableStateOf(NewDebateForm()) }
    val picked = form.personaIds.mapNotNull { id -> personas.firstOrNull { it.id == id } }
    val payload = form.toPayload(personas)
    Column(modifier.fillMaxWidth()) {
        SheetHeader("New debate", onDismiss)
        Column(
            Modifier.fillMaxWidth().weight(1f, fill = false).verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(top = 8.dp, bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            GoalFields(form) { form = it }
            LabeledField("Topic (optional)", form.topic, "The question is used if empty", fieldModifier = Modifier.testTag("debate_topic")) { form = form.copy(topic = it) }
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SectionLabel(if (form.kind.needsFolder) "Project folder · required" else "Project folder · optional")
                val env = form.projectDir?.let { Environment.Folder(it) } ?: Environment.None
                EnvironmentPicker(env, recentFolders, environments, onChange = { form = form.copy(projectDir = (it as? Environment.Folder)?.path) })
            }
            SectionLabel("Who · in speaking order")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                personas.forEach { p -> Member(p, form.personaIds.indexOf(p.id)) { form = form.copy(personaIds = toggleMember(form.personaIds, p.id)) } }
            }
            if (needsModerator(picked)) ModeratorField(picked, form.moderatorId) { form = form.copy(moderatorId = it) }
            LabeledField("Max turns (all of them together)", form.maxTurns, number = true) { form = form.copy(maxTurns = it.filter(Char::isDigit).take(3)) }
            Text(
                "They speak in rounds and can pass. When it closes, the moderator drafts the result and you approve or discard it.",
                style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted,
            )
        }
        BottomAction("Start debate", { payload?.let(onStart) }, Modifier.testTag("debate_start"), enabled = payload != null)
    }
}

/** Hoja inferior en móvil para abrir un debate en grupo. */
@Composable
fun NewDebateSheet(
    personas: List<PersonaSummary>,
    recentFolders: List<String>,
    environments: EnvironmentRepository,
    onStart: (DebateStartPayload) -> Unit,
    onDismiss: () -> Unit,
) {
    PotionSheet(onDismiss) { NewDebateContent(personas, recentFolders, environments, onStart, onDismiss) }
}

/** Una persona que se puede sumar: su número en el orden, si está dentro. */
@Composable
internal fun Member(p: PersonaSummary, index: Int, onClick: () -> Unit) {
    val c = Potion.colors
    val look = PersonaLooks.of(p)
    val on = index >= 0
    SegmentChip(
        p.name, selected = on, style = SegmentStyle.Soft, role = Role.Checkbox,
        onClickLabel = if (on) "Remove ${p.name}" else "Add ${p.name}",
        leading = { PersonaMascot(look, if (on) MascotState.Idle else MascotState.Sleeping, 28.dp, primary = look.primary) },
        trailing = if (on) ({ CircleBadge("${index + 1}", c.primary, c.onPrimary) }) else null,
        onClick = onClick,
    )
}
