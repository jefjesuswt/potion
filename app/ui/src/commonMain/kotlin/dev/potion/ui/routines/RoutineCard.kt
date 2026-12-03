package dev.potion.ui.routines

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import dev.potion.ui.components.PotionSwitch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.Routine
import dev.potion.shared.protocol.RoutineDraft
import dev.potion.ui.components.InsetCard
import dev.potion.ui.components.PillSize
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.persona.roleLabel
import dev.potion.ui.sessions.shortFolder
import dev.potion.ui.theme.Potion

internal fun draftFromRoutine(r: Routine) = RoutineDraft(
    id = r.id, name = r.name, personaId = r.personaId, projectDir = r.projectDir, prompt = r.prompt,
    schedule = r.schedule, enabled = r.enabled, timezone = r.timezone, access = r.access,
    missedRuns = r.missedRuns, notify = r.notify,
)

/** «Kai · Worker · demo-app», o «No environment» sin carpeta. */
internal fun whoLine(r: Routine, persona: PersonaSummary?): String = listOfNotNull(
    persona?.name ?: r.personaId,
    persona?.let { roleLabel(it.role) }?.takeIf { it.isNotBlank() },
    r.projectDir?.let { shortFolder(it) } ?: "No environment",
).joinToString(" · ")

/**
 * Tarjeta de una rutina (docs/features/rutinas.md): quién, cuándo, qué dispara, qué hace, qué puede tocar y
 * cómo le fue.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun RoutineCard(
    routine: Routine,
    persona: PersonaSummary?,
    now: Long,
    onEdit: () -> Unit,
    onToggle: (Boolean) -> Unit,
    onRunNow: () -> Unit,
    onToggleRuns: () -> Unit,
    modifier: Modifier = Modifier,
    /** En un sitio estrecho (móvil), Schedule y Trigger van uno debajo del otro. */
    stackBlocks: Boolean = false,
) {
    val c = Potion.colors
    val r = routine
    val state = cardState(r, now)
    val look = PersonaLooks.of(persona)
    InsetCard(
        modifier = modifier.testTag("routine_item_${r.id}").alpha(if (r.enabled) 1f else 0.7f),
        color = c.surface2,
        border = c.border,
        padding = PaddingValues(16.dp),
        spacing = 14.dp,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            PersonaMascot(look, if (state == CardState.Running) MascotState.Running else MascotState.Idle, 36.dp, primary = look.primary)
            Column(Modifier.weight(1f)) {
                Text(r.name, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(whoLine(r, persona), style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            state?.let { StatusPill(it.label, it.tone, Modifier.testTag("routine_state_${r.id}"), size = PillSize.Small) }
            PotionSwitch(r.enabled, onToggle, Modifier.testTag("routine_toggle_${r.id}"))
        }

        if (stackBlocks) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ScheduleBlock(r, state, now, Modifier.fillMaxWidth())
                TriggerBlock(r, Modifier.fillMaxWidth())
            }
        } else {
            Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                ScheduleBlock(r, state, now, Modifier.weight(1f).fillMaxHeight())
                TriggerBlock(r, Modifier.weight(1f).fillMaxHeight())
            }
        }

        Column(Modifier.testTag("routine_prompt_${r.id}"), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            CardSectionTitle(PotionIcons.File, "Does")
            Text(r.prompt.trim(), style = MaterialTheme.typography.bodyMedium, maxLines = 3, overflow = TextOverflow.Ellipsis)
        }

        Column(Modifier.testTag("routine_access_${r.id}"), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            CardSectionTitle(PotionIcons.Terminal, "Can run without asking")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                r.access.commands.forEach { CommandChip(it) }
                AccessTag("Read files", Tone.Neutral)
                if (r.access.edits) AccessTag("Edits files", Tone.Warn) else AccessTag("No edits", Tone.Neutral)
                if (r.access.web) AccessTag("Web", Tone.Info)
            }
        }

        Column(Modifier.testTag("routine_footer_${r.id}"), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            HorizontalDivider(color = c.border)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                RecentBars(r.recent, Modifier.testTag("routine_recent_${r.id}"))
                Text(
                    lastRunLine(r, now), Modifier.weight(1f), style = MaterialTheme.typography.bodySmall,
                    color = if (state == CardState.Failing) c.err else c.muted, maxLines = 2, overflow = TextOverflow.Ellipsis,
                )
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End)) {
                SecondaryPill("Run now", onRunNow, Modifier.testTag("routine_run_${r.id}"))
                SecondaryPill("Edit", onEdit, Modifier.testTag("routine_edit_${r.id}"))
                SecondaryPill("History", onToggleRuns, Modifier.testTag("routine_runs_toggle_${r.id}"))
            }
        }
    }
}

@Composable
private fun ScheduleBlock(r: Routine, state: CardState?, now: Long, modifier: Modifier) {
    val c = Potion.colors
    val next = when {
        !r.enabled -> "No next run"
        r.timezone != null -> "${nextRunLabel(r.nextRunAt, now)} · your time"
        else -> nextRunLabel(r.nextRunAt, now)
    }
    CardBlock(PotionIcons.Clock, "Schedule", modifier.testTag("routine_schedule_${r.id}")) {
        BlockLine(describeSchedule(r.schedule))
        listOfNotNull(cronOf(r.schedule), r.timezone).joinToString(" · ").takeIf { it.isNotEmpty() }?.let { BlockLine(it, mono = true) }
        BlockLine(next, color = if (state == CardState.Overdue) c.warn else c.info)
    }
}

@Composable
private fun TriggerBlock(r: Routine, modifier: Modifier) {
    CardBlock(PotionIcons.Refresh, "Trigger", modifier.testTag("routine_trigger_${r.id}")) {
        BlockLine("On schedule, or by hand")
        BlockLine(missedLabel(r.missedRuns), muted = true)
        BlockLine(notifyLabel(r.notify), muted = true)
    }
}
