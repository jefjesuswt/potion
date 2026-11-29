package dev.potion.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.MEMORY_MAX
import dev.potion.shared.protocol.MemoryProposal
import dev.potion.shared.protocol.MemoryProposalDecision
import dev.potion.shared.protocol.PersonaProfile
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.USER_MAX
import dev.potion.ui.components.Banner
import dev.potion.ui.components.EmptyHint
import dev.potion.ui.components.InsetCard
import dev.potion.ui.components.LabeledField
import dev.potion.ui.components.ListRow
import dev.potion.ui.components.LoadingBox
import dev.potion.ui.components.PageSection
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.ProgressBar
import dev.potion.ui.components.RowDensity
import dev.potion.ui.components.Tone
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

const val KNOWLEDGE_WARN_RATIO = 0.85f

/** Tono del contador y la barra de uso de USER.md / MEMORY.md (aviso al pasar el 85 %). */
fun knowledgeUsageTone(chars: Int, max: Int = MEMORY_MAX): Tone = when {
    chars > max -> Tone.Err
    chars.toFloat() / max.toFloat() > KNOWLEDGE_WARN_RATIO -> Tone.Warn
    else -> Tone.Info
}

/** Acceso al hub para Ajustes → Knowledge: USER.md, MEMORY.md por persona y propuestas de reflect. */
class KnowledgeAccess(
    val loadUser: suspend () -> String,
    val saveUser: suspend (String) -> Unit,
    val loadPersona: suspend (String) -> PersonaProfile = { error("Persona loading not configured") },
    val savePersona: suspend (PersonaProfile) -> Unit = {},
    val proposals: StateFlow<List<MemoryProposal>> = MutableStateFlow(emptyList()),
    val resolveProposal: suspend (String, MemoryProposalDecision) -> MemoryProposal = { _, _ -> error("Proposal resolution not configured") },
    val reflect: suspend () -> List<MemoryProposal> = { emptyList() },
)

/** Estado compartido entre la lista de MEMORY.md y la bandeja de propuestas (p. ej. al desplegar si falta sitio). */
@Stable
class KnowledgeSectionState(
    private val knowledge: KnowledgeAccess,
    private val scope: CoroutineScope,
) {
    var profiles by mutableStateOf<Map<String, PersonaProfile>>(emptyMap())
    var expandedId by mutableStateOf<String?>(null)
    var loadingId by mutableStateOf<String?>(null)
    var memoryDraft by mutableStateOf("")
    var memoryError by mutableStateOf<String?>(null)
    var savingMemory by mutableStateOf(false)

    fun refreshPersona(id: String) {
        scope.launch {
            runCatching { knowledge.loadPersona(id) }
                .onSuccess { prof ->
                    profiles = profiles + (id to prof)
                    if (expandedId == id) memoryDraft = prof.memory
                }
                .onFailure { if (expandedId == id) memoryError = it.message ?: "Failed to load MEMORY.md." }
            if (loadingId == id) loadingId = null
        }
    }

    fun openPersona(id: String) {
        expandedId = id
        memoryError = null
        val cached = profiles[id]
        if (cached != null) memoryDraft = cached.memory else loadingId = id
        refreshPersona(id)
    }

    fun togglePersona(id: String) {
        if (expandedId == id) { expandedId = null; memoryError = null } else openPersona(id)
    }

    fun onDraftChange(next: String) {
        memoryDraft = next
        memoryError = null
    }

    fun savePersona(id: String) {
        if (memoryDraft.length > MEMORY_MAX) {
            memoryError = "MEMORY.md exceeds $MEMORY_MAX characters. Trim it before saving."
            return
        }
        val base = profiles[id] ?: return
        val updated = base.copy(memory = memoryDraft)
        savingMemory = true
        scope.launch {
            runCatching { knowledge.savePersona(updated) }
                .onSuccess { profiles = profiles + (id to updated); memoryError = null }
                .onFailure { memoryError = it.message ?: "Failed to save MEMORY.md." }
            savingMemory = false
        }
    }
}

@Composable
fun rememberKnowledgeSectionState(knowledge: KnowledgeAccess): KnowledgeSectionState {
    val scope = rememberCoroutineScope()
    return remember(knowledge) { KnowledgeSectionState(knowledge, scope) }
}

/** Ajustes → Knowledge (`docs/features/conocimiento.md`): USER.md, memoria por persona y aprendizajes por revisar. */
@Composable
fun KnowledgeSection(personas: List<PersonaSummary>, knowledge: KnowledgeAccess) {
    val state = rememberKnowledgeSectionState(knowledge)
    AboutYouCard(knowledge)
    MemoryPerPersonaCard(personas, state)
    LearningsSection(
        personas = personas,
        knowledge = knowledge,
        onApproved = { pid -> if (pid in state.profiles || state.expandedId == pid) state.refreshPersona(pid) },
        onMemoryFull = state::openPersona,
    )
}

/** Versión perezosa para `LazyColumn` en móvil: cada bloque se compone solo al acercarse a pantalla. */
internal fun LazyListScope.knowledgeSectionItems(
    personas: List<PersonaSummary>,
    knowledge: KnowledgeAccess,
    state: KnowledgeSectionState,
) {
    item(key = "knowledge_about") { AboutYouCard(knowledge) }
    item(key = "knowledge_memory") { MemoryPerPersonaCard(personas, state) }
    item(key = "knowledge_learnings") {
        LearningsSection(
            personas = personas,
            knowledge = knowledge,
            onApproved = { pid -> if (pid in state.profiles || state.expandedId == pid) state.refreshPersona(pid) },
            onMemoryFull = state::openPersona,
        )
    }
}

@Composable
private fun AboutYouCard(knowledge: KnowledgeAccess) {
    val scope = rememberCoroutineScope()
    val c = Potion.colors
    var loaded by remember(knowledge) { mutableStateOf<String?>(null) }
    var text by remember(knowledge) { mutableStateOf("") }
    var error by remember(knowledge) { mutableStateOf<String?>(null) }
    var saving by remember(knowledge) { mutableStateOf(false) }

    LaunchedEffect(knowledge) {
        runCatching { knowledge.loadUser() }
            .onSuccess { loaded = it; text = it; error = null }
            .onFailure { loaded = ""; error = it.message ?: "Failed to load USER.md." }
    }

    PageSection("About you (USER.md)", "Every persona reads this: who you are, your preferences and habits. They add to it as they learn; the limit makes them keep only what matters.") {
        if (loaded == null) EmptyHint("Loading…", Modifier.padding(vertical = 12.dp))
        else Column(Modifier.padding(vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            LabeledField("Profile", text, "I'm…, I prefer…, I usually…", lines = 6, fieldModifier = Modifier.testTag("knowledge_user_input")) {
                text = it; error = null
            }
            error?.let { Banner(Tone.Err, Modifier.testTag("knowledge_user_error"), text = it, compact = true) }
            val countColor = when (knowledgeUsageTone(text.length, USER_MAX)) {
                Tone.Err -> c.err
                Tone.Warn -> c.warn
                else -> c.muted
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("${text.length}/$USER_MAX", Modifier.testTag("knowledge_user_count"), style = MaterialTheme.typography.labelSmall, color = countColor)
                PrimaryPill(
                    "Save",
                    onClick = {
                        if (text.length > USER_MAX) error = "USER.md exceeds $USER_MAX characters. Trim it before saving."
                        else {
                            saving = true
                            scope.launch {
                                runCatching { knowledge.saveUser(text) }
                                    .onSuccess { loaded = text; error = null }
                                    .onFailure { error = it.message ?: "Failed to save USER.md." }
                                saving = false
                            }
                        }
                    },
                    modifier = Modifier.testTag("save_user_btn"),
                    enabled = !saving && text != loaded,
                )
            }
        }
    }
}

@Composable
private fun MemoryPerPersonaCard(
    personas: List<PersonaSummary>,
    state: KnowledgeSectionState,
) {
    val c = Potion.colors
    PageSection("Memory per persona", "What each persona remembers across sessions. Tap a row to edit its MEMORY.md.") {
        if (personas.isEmpty()) {
            EmptyHint("No personas yet.", Modifier.padding(vertical = 12.dp))
            return@PageSection
        }
        Column(Modifier.padding(vertical = 6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            personas.forEach { p ->
                val expanded = state.expandedId == p.id
                val loading = expanded && state.loadingId == p.id
                val chars = if (expanded && !loading && p.id in state.profiles) state.memoryDraft.length
                else state.profiles[p.id]?.memory?.length ?: p.memoryChars
                val look = PersonaLooks.of(p)
                ListRow(
                    title = p.name,
                    onClick = { state.togglePersona(p.id) },
                    modifier = Modifier.testTag("knowledge_persona_${p.id}"),
                    selected = expanded,
                    density = RowDensity.Media,
                    leading = { PersonaMascot(look, MascotState.Idle, 32.dp, primary = look.primary) },
                    trailing = {
                        chars?.let { len ->
                            val tone = knowledgeUsageTone(len, MEMORY_MAX)
                            val barColor = when (tone) { Tone.Err -> c.err; Tone.Warn -> c.warn; else -> c.info }
                            val textColor = when (tone) { Tone.Err -> c.err; Tone.Warn -> c.warn; else -> c.muted }
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                ProgressBar(
                                    len.toFloat() / MEMORY_MAX.toFloat(), barColor,
                                    Modifier.width(72.dp).testTag("knowledge_usage_bar_${p.id}").semantics { stateDescription = tone.name.lowercase() },
                                )
                                Text("$len/$MEMORY_MAX", Modifier.testTag("knowledge_usage_${p.id}"), style = MaterialTheme.typography.labelSmall, color = textColor)
                            }
                        }
                        Icon(if (expanded) PotionIcons.ChevronUp else PotionIcons.ChevronDown, null, Modifier.size(16.dp), tint = c.muted)
                    },
                )
                if (expanded) {
                    InsetCard(color = c.surface2, shape = PotionShapes.sm, spacing = 10.dp) {
                        if (loading) LoadingBox(Modifier.fillMaxWidth().padding(vertical = 12.dp))
                        else {
                            LabeledField(null, state.memoryDraft, "One line per memory", lines = 5, fieldModifier = Modifier.testTag("knowledge_memory_input_${p.id}"), onChange = state::onDraftChange)
                            state.memoryError?.let { Banner(Tone.Err, Modifier.testTag("knowledge_memory_error"), text = it, compact = true) }
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                                PrimaryPill("Save", { state.savePersona(p.id) }, Modifier.testTag("knowledge_save_${p.id}"), enabled = !state.savingMemory)
                            }
                        }
                    }
                }
            }
        }
    }
}
