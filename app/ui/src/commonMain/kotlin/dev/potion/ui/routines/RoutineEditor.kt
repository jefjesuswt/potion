package dev.potion.ui.routines

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.RoutineDraft
import dev.potion.shared.protocol.RoutineSchedule
import dev.potion.ui.components.Banner
import dev.potion.ui.components.LabeledField
import dev.potion.ui.components.PillSize
import dev.potion.ui.components.PotionSheet
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.SegmentChip
import dev.potion.ui.components.SegmentStyle
import dev.potion.ui.components.SheetHeader
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone

private enum class ScheduleKind { Daily, Weekly, Interval }

private val WeekDays = listOf("Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat")

/** Hoja inferior en móvil para crear o editar una rutina. */
@Composable
fun RoutineEditorSheet(
    draft: RoutineDraft,
    personas: List<PersonaSummary>,
    recentFolders: List<String>,
    onSave: (RoutineDraft) -> Unit,
    onDelete: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    PotionSheet(onDismiss) {
        RoutineEditorContent(draft, personas, recentFolders, onSave, onDelete, onDismiss)
    }
}

/** Contenido del editor de rutina: panel lateral en escritorio y cuerpo de [RoutineEditorSheet] en móvil. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun RoutineEditorContent(
    draft: RoutineDraft,
    personas: List<PersonaSummary>,
    recentFolders: List<String>,
    onSave: (RoutineDraft) -> Unit,
    onDelete: (String) -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var name by remember(draft) { mutableStateOf(draft.name) }
    var personaId by remember(draft) { mutableStateOf(draft.personaId) }
    var projectDir by remember(draft) { mutableStateOf(draft.projectDir.orEmpty()) }
    var prompt by remember(draft) { mutableStateOf(draft.prompt) }
    var enabled by remember(draft) { mutableStateOf(draft.enabled) }
    var kind by remember(draft) {
        mutableStateOf(
            when (draft.schedule) {
                is RoutineSchedule.Daily -> ScheduleKind.Daily
                is RoutineSchedule.Weekly -> ScheduleKind.Weekly
                is RoutineSchedule.Interval -> ScheduleKind.Interval
            },
        )
    }
    var dayOfWeek by remember(draft) {
        mutableIntStateOf((draft.schedule as? RoutineSchedule.Weekly)?.dayOfWeek ?: 1)
    }
    var hourText by remember(draft) {
        mutableStateOf(
            when (val s = draft.schedule) {
                is RoutineSchedule.Daily -> s.hour.toString()
                is RoutineSchedule.Weekly -> s.hour.toString()
                is RoutineSchedule.Interval -> "9"
            },
        )
    }
    var minuteText by remember(draft) {
        mutableStateOf(
            when (val s = draft.schedule) {
                is RoutineSchedule.Daily -> s.minute.toString()
                is RoutineSchedule.Weekly -> s.minute.toString()
                is RoutineSchedule.Interval -> "0"
            },
        )
    }
    var everyText by remember(draft) {
        mutableStateOf(
            when (val s = draft.schedule) {
                is RoutineSchedule.Interval -> s.everyMinutes.toString()
                else -> "60"
            },
        )
    }
    var validationError by remember(draft) { mutableStateOf<String?>(null) }

    val previewSchedule = previewSchedule(kind, dayOfWeek, hourText, minuteText, everyText)

    fun submit() {
        val result = buildRoutineDraft(
            id = draft.id,
            name = name,
            personaId = personaId,
            projectDir = projectDir,
            prompt = prompt,
            kind = kind,
            dayOfWeek = dayOfWeek,
            hourText = hourText,
            minuteText = minuteText,
            everyText = everyText,
            enabled = enabled,
        )
        result.fold(
            onSuccess = { built ->
                validationError = null
                onSave(built)
            },
            onFailure = { err ->
                validationError = err.message ?: "Invalid routine."
            },
        )
    }

    Column(modifier.fillMaxWidth().testTag("routine_editor")) {
        SheetHeader("Routine", onDismiss)
        Column(
            Modifier.fillMaxWidth().weight(1f, fill = false).verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            validationError?.let { msg ->
                Banner(Tone.Err, Modifier.testTag("routine_editor_error"), text = msg, compact = true)
            }
            LabeledField(
                label = "Name",
                value = name,
                placeholder = "Daily audit",
                fieldModifier = Modifier.testTag("routine_name"),
            ) { name = it }

            if (personas.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Persona", style = MaterialTheme.typography.labelLarge)
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        personas.forEach { p ->
                            SegmentChip(
                                text = p.name,
                                selected = personaId == p.id,
                                modifier = Modifier.testTag("routine_persona_${p.id}"),
                                style = SegmentStyle.Outline,
                            ) { personaId = p.id }
                        }
                    }
                }
            } else {
                LabeledField(
                    label = "Persona",
                    value = personaId,
                    placeholder = "ada",
                    fieldModifier = Modifier.testTag("routine_persona"),
                ) { personaId = it }
            }

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                LabeledField(
                    label = "Project",
                    value = projectDir,
                    placeholder = "/path/to/repo",
                    fieldModifier = Modifier.testTag("routine_project"),
                ) { projectDir = it }
                if (recentFolders.isNotEmpty()) {
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        recentFolders.take(4).forEach { folder ->
                            val shortName = folder.trimEnd('/').substringAfterLast('/').ifEmpty { folder }
                            SegmentChip(shortName, projectDir == folder, style = SegmentStyle.Soft) {
                                projectDir = folder
                            }
                        }
                    }
                }
            }

            LabeledField(
                label = "Prompt",
                value = prompt,
                placeholder = "What should the persona do?",
                lines = 3,
                fieldModifier = Modifier.testTag("routine_prompt"),
            ) { prompt = it }

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Schedule", style = MaterialTheme.typography.labelLarge)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    SegmentChip("daily", kind == ScheduleKind.Daily, Modifier.testTag("routine_kind_daily")) {
                        kind = ScheduleKind.Daily
                    }
                    SegmentChip("weekly", kind == ScheduleKind.Weekly, Modifier.testTag("routine_kind_weekly")) {
                        kind = ScheduleKind.Weekly
                    }
                    SegmentChip("interval", kind == ScheduleKind.Interval, Modifier.testTag("routine_kind_interval")) {
                        kind = ScheduleKind.Interval
                    }
                }
            }

            when (kind) {
                ScheduleKind.Daily, ScheduleKind.Weekly -> {
                    if (kind == ScheduleKind.Weekly) {
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            WeekDays.forEachIndexed { index, label ->
                                SegmentChip(
                                    text = label,
                                    selected = dayOfWeek == index,
                                    modifier = Modifier.testTag("routine_day_$index"),
                                    style = SegmentStyle.Soft,
                                ) { dayOfWeek = index }
                            }
                        }
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        LabeledField(
                            label = "Hour",
                            value = hourText,
                            number = true,
                            modifier = Modifier.weight(1f),
                            fieldModifier = Modifier.testTag("routine_hour"),
                        ) { hourText = it }
                        LabeledField(
                            label = "Minute",
                            value = minuteText,
                            number = true,
                            modifier = Modifier.weight(1f),
                            fieldModifier = Modifier.testTag("routine_minute"),
                        ) { minuteText = it }
                    }
                }
                ScheduleKind.Interval -> {
                    LabeledField(
                        label = "Every N minutes",
                        value = everyText,
                        number = true,
                        fieldModifier = Modifier.testTag("routine_every"),
                    ) { everyText = it }
                }
            }

            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Switch(
                    checked = enabled,
                    onCheckedChange = { enabled = it },
                    modifier = Modifier.testTag("routine_editor_enabled"),
                )
                Text("Enabled", style = MaterialTheme.typography.bodyMedium)
                StatusPill(scheduleLabel(previewSchedule), Tone.Neutral, size = PillSize.Small)
            }
        }

        Row(
            Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            PrimaryPill("Save", ::submit, Modifier.testTag("routine_save"))
            SecondaryPill("Close", onDismiss, Modifier.testTag("routine_editor_cancel"))
            draft.id?.let { id ->
                SecondaryPill("Delete", { onDelete(id) }, Modifier.testTag("routine_delete"))
            }
        }
    }
}

private fun previewSchedule(
    kind: ScheduleKind,
    dayOfWeek: Int,
    hourText: String,
    minuteText: String,
    everyText: String,
): RoutineSchedule {
    val h = hourText.trim().toIntOrNull()?.coerceIn(0, 23) ?: 9
    val m = minuteText.trim().toIntOrNull()?.coerceIn(0, 59) ?: 0
    val every = everyText.trim().toIntOrNull()?.coerceIn(1, 10_080) ?: 60
    return when (kind) {
        ScheduleKind.Daily -> RoutineSchedule.Daily(h, m)
        ScheduleKind.Weekly -> RoutineSchedule.Weekly(dayOfWeek.coerceIn(0, 6), h, m)
        ScheduleKind.Interval -> RoutineSchedule.Interval(every)
    }
}

private fun buildRoutineDraft(
    id: String?,
    name: String,
    personaId: String,
    projectDir: String,
    prompt: String,
    kind: ScheduleKind,
    dayOfWeek: Int,
    hourText: String,
    minuteText: String,
    everyText: String,
    enabled: Boolean,
): Result<RoutineDraft> {
    val cleanName = name.trim()
    if (cleanName.isEmpty()) return Result.failure(IllegalArgumentException("The routine needs a name."))
    val cleanPersona = personaId.trim()
    if (cleanPersona.isEmpty()) return Result.failure(IllegalArgumentException("Pick a persona for the routine."))
    if (prompt.trim().isEmpty()) return Result.failure(IllegalArgumentException("The routine needs a prompt."))
    val schedule = when (kind) {
        ScheduleKind.Daily -> {
            val h = parseIntInRange(hourText, "Hour", 0, 23) ?: return Result.failure(IllegalArgumentException("Hour must be 0–23."))
            val m = parseIntInRange(minuteText, "Minute", 0, 59) ?: return Result.failure(IllegalArgumentException("Minute must be 0–59."))
            RoutineSchedule.Daily(h, m)
        }
        ScheduleKind.Weekly -> {
            val h = parseIntInRange(hourText, "Hour", 0, 23) ?: return Result.failure(IllegalArgumentException("Hour must be 0–23."))
            val m = parseIntInRange(minuteText, "Minute", 0, 59) ?: return Result.failure(IllegalArgumentException("Minute must be 0–59."))
            RoutineSchedule.Weekly(dayOfWeek.coerceIn(0, 6), h, m)
        }
        ScheduleKind.Interval -> {
            val every = parseIntInRange(everyText, "Interval", 1, 10_080) ?: return Result.failure(IllegalArgumentException("Interval must be 1–10080."))
            RoutineSchedule.Interval(every)
        }
    }
    return Result.success(
        RoutineDraft(
            id = id,
            name = cleanName,
            personaId = cleanPersona,
            projectDir = projectDir.trim().ifEmpty { null },
            prompt = prompt,
            schedule = schedule,
            enabled = enabled,
        ),
    )
}

private fun parseIntInRange(raw: String, @Suppress("UNUSED_PARAMETER") label: String, min: Int, max: Int): Int? =
    raw.trim().toIntOrNull()?.takeIf { it in min..max }
