package dev.potion.ui.persona

import androidx.compose.animation.Crossfade
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.AGY
import dev.potion.shared.protocol.CLAUDE
import dev.potion.shared.protocol.EvalResult
import dev.potion.shared.protocol.MEMORY_MAX
import dev.potion.shared.protocol.ModelOption
import dev.potion.shared.protocol.OPENCODE
import dev.potion.shared.protocol.PermissionMode
import dev.potion.shared.protocol.PersonaProfile
import dev.potion.ui.chat.ComposerMenu
import dev.potion.ui.chat.MenuOption
import dev.potion.ui.chat.effortLabel
import dev.potion.ui.chat.modeLabel
import dev.potion.ui.chat.modelLabel
import dev.potion.ui.chat.runtimeLabel
import dev.potion.ui.components.BottomAction
import dev.potion.ui.components.LabeledField
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.SegmentChip
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.mascot.MascotAction
import dev.potion.ui.mascot.MascotCue
import dev.potion.ui.mascot.MascotLook
import dev.potion.ui.mascot.MascotPalette
import dev.potion.ui.mascot.MascotShapes
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/** Los roles de `roles/` que la app ofrece. */
val PersonaRoles = listOf("coordinador", "worker", "verificador", "revisor")

/** Una persona nueva: worker de Claude, con la forma y el color que se elijan. */
fun newPersona(models: List<ModelOption>) = PersonaProfile(
    id = "", name = "", role = "worker", model = models.firstOrNull { it.runtime == CLAUDE }?.value ?: "sonnet",
    color = "ember", shape = "cloud",
)

/** id de carpeta a partir del nombre: "Lía Pérez" → "lia-perez". */
fun personaId(name: String): String {
    val plain = name.lowercase().map { "áàäâéèëêíìïîóòöôúùüûñç".indexOf(it).let { i -> if (i < 0) it else "aaaaeeeeiiiioooouuuunc"[i] } }.joinToString("")
    return plain.replace(Regex("[^a-z0-9]+"), "-").trim('-')
}

/**
 * Contenido del editor de persona: sirve tanto para el panel lateral derecho en escritorio como para
 * la hoja inferior ([PersonaEditorSheet]) en móvil. [load] null = persona nueva.
 */
@Composable
fun PersonaEditorContent(
    load: (suspend () -> PersonaProfile)?,
    models: List<ModelOption>,
    onSave: (PersonaProfile, create: Boolean) -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    loadEvals: (suspend () -> List<EvalResult>)? = null,
) {
    val loaded by produceState<PersonaProfile?>(if (load == null) newPersona(models) else null, load) {
        value = if (load == null) newPersona(models) else load()
    }
    val start = loaded
    if (start == null) Box(modifier.fillMaxWidth().height(240.dp), contentAlignment = Alignment.Center) { Text("Loading…", color = Potion.colors.muted) }
    else PersonaForm(start, create = load == null, models, onSave, onDismiss, modifier, loadEvals)
}

/** Hoja inferior en móvil para crear o editar una persona. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PersonaEditorSheet(
    load: (suspend () -> PersonaProfile)?,
    models: List<ModelOption>,
    onSave: (PersonaProfile, create: Boolean) -> Unit,
    onDismiss: () -> Unit,
    loadEvals: (suspend () -> List<EvalResult>)? = null,
) {
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = Potion.colors.surface) {
        PersonaEditorContent(load, models, onSave, onDismiss, loadEvals = loadEvals)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PersonaForm(
    start: PersonaProfile,
    create: Boolean,
    models: List<ModelOption>,
    onSave: (PersonaProfile, Boolean) -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    loadEvals: (suspend () -> List<EvalResult>)? = null,
) {
    val c = Potion.colors
    var p by remember(start) { mutableStateOf(start) }
    val look = PersonaLooks.of(p)
    val runtimeModels = models.filter { it.runtime == p.runtime }
    val id = if (create) personaId(p.name) else p.id
    var gaze by remember { mutableStateOf<MascotLook?>(null) }
    var stageSize by remember { mutableStateOf(IntSize.Zero) }
    var previewCue by remember { mutableStateOf<MascotCue?>(null) }
    var cueId by remember { mutableLongStateOf(1L) }
    Column(modifier.fillMaxWidth()) {
        Row(
            Modifier.fillMaxWidth().padding(start = 20.dp, end = 8.dp, top = 12.dp, bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(if (create) "New persona" else "Edit ${start.name}", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
            IconButton(onDismiss) { Icon(PotionIcons.Close, "Close", Modifier.size(18.dp), tint = c.muted) }
        }
        Column(
            Modifier.fillMaxWidth().weight(1f, fill = false).verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(top = 8.dp, bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            // La mascota sigue al ratón y rebota al cambiarle forma o color.
            Box(
                Modifier.fillMaxWidth().height(152.dp)
                    .onSizeChanged { stageSize = it }
                    .pointerInput(Unit) {
                        awaitPointerEventScope {
                            while (true) {
                                val e = awaitPointerEvent()
                                val pos = e.changes.firstOrNull()?.position ?: continue
                                gaze = when {
                                    e.type == PointerEventType.Exit || stageSize.width == 0 || stageSize.height == 0 -> null
                                    else -> MascotLook(
                                        ((pos.x / stageSize.width) * 2f - 1f).coerceIn(-1f, 1f),
                                        ((pos.y / stageSize.height) * 2f - 1f).coerceIn(-1f, 1f),
                                    )
                                }
                            }
                        }
                    },
                contentAlignment = Alignment.Center,
            ) { PersonaMascot(look, MascotState.Idle, 128.dp, primary = look.primary, gaze = gaze, cue = previewCue) }
            OutlinedTextField(
                p.name, { p = p.copy(name = it) }, placeholder = { Text("Name", Modifier.fillMaxWidth(), textAlign = TextAlign.Center) }, singleLine = true,
                textStyle = MaterialTheme.typography.titleLarge.copy(textAlign = TextAlign.Center, fontWeight = FontWeight.Medium), modifier = Modifier.fillMaxWidth(),
            )
            // Forma o color, uno a la vez: los dos juntos eran demasiadas bolitas.
            var colorTab by remember { mutableStateOf(false) }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally)) {
                SegmentChip("Shape", !colorTab) { colorTab = false }
                SegmentChip("Color", colorTab) { colorTab = true }
            }
            Crossfade(colorTab) { showColors ->
                FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (showColors) MascotPalette.all.forEach { col ->
                        Ring(col.id == look.color, col.name, { p = p.copy(color = col.id); previewCue = MascotCue(MascotAction.Bounce, cueId++) }) {
                            Box(Modifier.size(30.dp).clip(CircleShape).background(col.fill))
                        }
                    }
                    else MascotShapes.all.forEach { s ->
                        Ring(s.id == look.shape, "Shape ${s.id}", { p = p.copy(shape = s.id); previewCue = MascotCue(MascotAction.Bounce, cueId++) }) {
                            PersonaMascot(look.copy(shape = s.id), MascotState.Idle, 34.dp)
                        }
                    }
                }
            }
            Group("Role") { PersonaRoles.forEach { r -> SegmentChip(roleLabel(r), p.role == r) { p = p.copy(role = r) } } }
            Group("Runtime") {
                listOf(CLAUDE, OPENCODE, AGY).forEach { rid ->
                    SegmentChip(runtimeLabel(rid), p.runtime == rid) {
                        if (p.runtime != rid) p = p.copy(runtime = rid, model = models.firstOrNull { it.runtime == rid }?.value ?: p.model, effort = null, agent = null)
                    }
                }
            }
            ModelPicker(p.model, runtimeModels) { p = p.copy(model = it, effort = null) }
            runtimeModels.firstOrNull { it.value == p.model }?.efforts?.takeIf { it.isNotEmpty() }?.let { efforts ->
                Group("Effort") {
                    SegmentChip("Model's default", p.effort == null) { p = p.copy(effort = null) }
                    efforts.forEach { e -> SegmentChip(effortLabel(e), p.effort == e) { p = p.copy(effort = e) } }
                }
            }
            Group("Permissions") {
                listOf(PermissionMode.Default, PermissionMode.AcceptEdits, PermissionMode.Plan, PermissionMode.Auto).forEach { m ->
                    SegmentChip(modeLabel(m), p.permissionMode == m) { p = p.copy(permissionMode = m) }
                }
            }
            if (p.runtime == OPENCODE) LabeledField("OpenCode agent", p.agent.orEmpty(), "build, plan, revisor…") { p = p.copy(agent = it.trim().ifEmpty { null }) }
            LabeledField("Max turns per session", p.maxTurns.toString(), number = true) { v -> v.toIntOrNull()?.takeIf { it > 0 }?.let { p = p.copy(maxTurns = it) } }
            LabeledField("Allowed tools", p.tools.allow.joinToString("\n"), "One per line: Read, Bash(git status)…", lines = 3) { p = p.copy(tools = p.tools.copy(allow = lines(it))) }
            LabeledField("Denied tools", p.tools.deny.joinToString("\n"), "One per line: Bash(rm -rf *)…", lines = 3) { p = p.copy(tools = p.tools.copy(deny = lines(it))) }
            LabeledField("Personality (soul.md)", p.soul, "Who they are and how they work", lines = 6) { p = p.copy(soul = it) }
            LabeledField("Memory (MEMORY.md)", p.memory, "One line per memory", lines = 4, max = MEMORY_MAX) { p = p.copy(memory = it) }
            if (!create && loadEvals != null) PersonaEvalsSection(loadEvals)
        }
        BottomAction(if (create) "Create" else "Save", { onSave(p.copy(id = id, name = p.name.trim()), create) }, enabled = id.isNotEmpty() && p.model.isNotBlank())
    }
}

private fun lines(text: String): List<String> = text.lines().map { it.trim() }.filter { it.isNotEmpty() }

/** Elegible con un aro alrededor cuando está elegido (formas y colores). */
@Composable
private fun Ring(selected: Boolean, description: String, onClick: () -> Unit, content: @Composable () -> Unit) {
    Box(
        Modifier.size(44.dp).clip(CircleShape)
            .border(2.dp, if (selected) Potion.colors.fg.copy(alpha = 0.5f) else Potion.colors.surface, CircleShape)
            .clickable(role = Role.RadioButton, onClickLabel = description, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { content() }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Group(label: String, chips: @Composable () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(label, style = MaterialTheme.typography.labelLarge)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) { chips() }
    }
}

@Composable
private fun ModelPicker(model: String, options: List<ModelOption>, onPick: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Model", style = MaterialTheme.typography.labelLarge)
        Box {
            Row(
                Modifier.fillMaxWidth().clip(PotionShapes.md).background(Potion.colors.surface2).clickable(role = Role.Button) { open = true }.padding(horizontal = 14.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(modelLabel(model, options), Modifier.weight(1f))
                Icon(PotionIcons.ChevronDown, null, Modifier.size(16.dp), tint = Potion.colors.muted)
            }
            ComposerMenu(open, { open = false }, width = 300.dp, maxHeight = 360.dp) {
                if (options.isEmpty()) MenuOption("The hub hasn't listed models for this runtime", enabled = false) {}
                options.forEach { m -> MenuOption(m.displayName, selected = m.value == model, description = m.value) { onPick(m.value); open = false } }
            }
        }
    }
}
