package dev.potion.ui.routines

import dev.potion.ui.components.folderName
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.RoutineDraft
import dev.potion.ui.components.Banner
import dev.potion.ui.components.LabeledField
import dev.potion.ui.components.PotionSheet
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.SegmentChip
import dev.potion.ui.components.SegmentStyle
import dev.potion.ui.components.SheetHeader
import dev.potion.ui.components.Tone
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.theme.Potion
import kotlin.time.Clock

/** Hoja inferior en móvil para crear o editar una rutina. */
@Composable
fun RoutineEditorSheet(
    draft: RoutineDraft,
    personas: List<PersonaSummary>,
    recentFolders: List<String>,
    hubError: String?,
    onSave: (RoutineDraft) -> Unit,
    onDelete: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    PotionSheet(onDismiss) {
        RoutineEditorContent(draft, personas, recentFolders, hubError, onSave, onDelete, onDismiss)
    }
}

/**
 * Editor de una rutina, por secciones (docs/features/rutinas.md, estado 7): Basics, Schedule, What it does,
 * Access, y Missed runs y Result. Sin interruptor de activa: eso se hace desde la tarjeta.
 */
@Composable
fun RoutineEditorContent(
    draft: RoutineDraft,
    personas: List<PersonaSummary>,
    recentFolders: List<String>,
    hubError: String?,
    onSave: (RoutineDraft) -> Unit,
    onDelete: (String) -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var f by remember(draft) { mutableStateOf(fieldsOf(draft)) }
    var invalid by remember(draft) { mutableStateOf<String?>(null) }
    val now = remember(draft) { Clock.System.now().toEpochMilliseconds() }

    Column(modifier.fillMaxWidth().testTag("routine_editor")) {
        SheetHeader(if (draft.id == null) "New routine" else "Edit routine", onDismiss)
        Column(
            Modifier.fillMaxWidth().weight(1f, fill = false).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            EditorSection("Basics", "routine_basics") {
                LabeledField("Name", f.name, placeholder = "Routine name", fieldModifier = Modifier.testTag("routine_name")) { f = f.copy(name = it) }
                PersonaPicker(personas, f.personaId) { f = f.copy(personaId = it) }
                ProjectFolderField(f.projectDir, recentFolders) { f = f.copy(projectDir = it) }
            }
            ScheduleSection(f, now) { f = it }
            EditorSection("What it does", "routine_does") {
                LabeledField(null, f.prompt, placeholder = "What the routine should do", lines = 4, fieldModifier = Modifier.testTag("routine_prompt")) {
                    f = f.copy(prompt = it)
                }
            }
            AccessSection(f) { f = it }
            DeliverySection(f) { f = it }
        }
        // Junto a Save, para que se vea al pulsarlo aunque el formulario esté desplazado.
        (invalid ?: hubError)?.let {
            Banner(Tone.Err, Modifier.padding(horizontal = 16.dp, vertical = 6.dp).testTag("routine_editor_error"), text = it, compact = true)
        }
        HorizontalDivider(color = Potion.colors.border)
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            draft.id?.let { id -> SecondaryPill("Delete", { onDelete(id) }, Modifier.testTag("routine_delete")) }
            Spacer(Modifier.weight(1f))
            SecondaryPill("Cancel", onDismiss, Modifier.testTag("routine_editor_cancel"))
            PrimaryPill("Save", {
                f.build().fold(onSuccess = { invalid = null; onSave(it) }, onFailure = { invalid = it.message })
            }, Modifier.testTag("routine_save"))
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PersonaPicker(personas: List<PersonaSummary>, personaId: String, onSelect: (String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Persona", style = MaterialTheme.typography.labelLarge)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            personas.forEach { p ->
                val look = PersonaLooks.of(p)
                SegmentChip(
                    p.name, personaId == p.id, Modifier.testTag("routine_persona_${p.id}"), style = SegmentStyle.Outline,
                    leading = { PersonaMascot(look, MascotState.Idle, 18.dp, primary = look.primary) },
                ) { onSelect(p.id) }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ProjectFolderField(projectDir: String, recentFolders: List<String>, onChange: (String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        LabeledField(
            "Project folder (empty = no environment)", projectDir, placeholder = "/path/to/project",
            fieldModifier = Modifier.testTag("routine_project"),
        ) { onChange(it) }
        if (recentFolders.isNotEmpty()) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                recentFolders.take(4).forEach { folder ->
                    SegmentChip(folderName(folder), projectDir == folder, style = SegmentStyle.Soft) {
                        onChange(folder)
                    }
                }
            }
        }
    }
}
