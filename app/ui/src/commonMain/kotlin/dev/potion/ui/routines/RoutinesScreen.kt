package dev.potion.ui.routines

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.potion.shared.data.RoutineRepository
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.Routine
import dev.potion.shared.protocol.RoutineDraft
import dev.potion.shared.protocol.RoutineRun
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.app.BackHandlerCompat
import dev.potion.ui.components.Banner
import dev.potion.ui.components.EmptyState
import dev.potion.ui.components.HandleSide
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.ReadingWidth
import dev.potion.ui.components.ResizablePane
import dev.potion.ui.components.ScreenHeader
import dev.potion.ui.components.Tone
import dev.potion.ui.components.rememberPaneWidth
import dev.potion.ui.theme.Potion
import kotlinx.coroutines.launch
import kotlin.time.Clock

const val ROUTINES_EMPTY_TITLE = "Schedule work for your team"

/**
 * Pantalla de rutinas programadas: lista, toggle de activación, ejecución manual, historial y editor.
 * Contrato: `docs/features/rutinas.md`.
 */
@Composable
fun RoutinesScreen(
    repo: RoutineRepository,
    personas: List<PersonaSummary>,
    recentFolders: List<String> = emptyList(),
    wide: Boolean = true,
    onOpenSession: (String) -> Unit = {},
    onBack: (() -> Unit)? = null,
    sessions: List<SessionSummary> = emptyList(),
) {
    val c = Potion.colors
    val scope = rememberCoroutineScope()
    val routines by repo.routines.collectAsState()
    var editing by remember { mutableStateOf<RoutineDraft?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var selectedRunsId by remember { mutableStateOf<String?>(null) }
    var runsByRoutine by remember { mutableStateOf<Map<String, List<RoutineRun>>>(emptyMap()) }
    var loadingRuns by remember { mutableStateOf(false) }

    fun openNew() {
        error = null
        editing = newRoutineDraft(personas.firstOrNull()?.id.orEmpty())
    }

    fun toggleRoutine(routine: Routine, enabled: Boolean) {
        error = null
        scope.launch {
            runCatching { repo.save(draftFromRoutine(routine).copy(enabled = enabled)) }
                .onFailure { error = it.message ?: "Could not update routine." }
        }
    }

    fun runNow(routine: Routine) {
        error = null
        scope.launch {
            runCatching { repo.runNow(routine.id) }
                .onSuccess { run ->
                    val existing = runsByRoutine[routine.id].orEmpty().filterNot { it.id == run.id }
                    runsByRoutine = runsByRoutine + (routine.id to (listOf(run) + existing))
                }
                .onFailure { error = it.message ?: "Could not run routine." }
        }
    }

    fun toggleRuns(routineId: String) {
        if (selectedRunsId == routineId) {
            selectedRunsId = null
            return
        }
        selectedRunsId = routineId
        loadingRuns = true
        error = null
        scope.launch {
            runCatching { repo.runs(routineId) }
                .onSuccess { runs -> runsByRoutine = runsByRoutine + (routineId to runs) }
                .onFailure { error = it.message ?: "Could not load run history." }
            loadingRuns = false
        }
    }

    fun saveDraft(draft: RoutineDraft) {
        error = null
        scope.launch {
            runCatching { repo.save(draft) }
                .onSuccess { editing = null }
                .onFailure { error = it.message ?: "Could not save routine." }
        }
    }

    fun deleteRoutine(routineId: String) {
        error = null
        scope.launch {
            runCatching { repo.delete(routineId) }
                .onSuccess {
                    editing = null
                    if (selectedRunsId == routineId) selectedRunsId = null
                }
                .onFailure { error = it.message ?: "Could not delete routine." }
        }
    }

    val listPane = @Composable { mod: Modifier ->
        val pad = if (onBack == null) 24.dp else 16.dp
        val now = Clock.System.now().toEpochMilliseconds()
        Column(mod.fillMaxSize().background(c.bg)) {
            ScreenHeader(
                title = "Routines",
                onBack = onBack,
                actions = {
                    PrimaryPill("New routine", ::openNew, Modifier.testTag("routine_new"))
                },
            )
            // Con el editor abierto el error va dentro del editor (estado 9), no también aquí.
            error?.takeIf { editing == null }?.let { msg ->
                Banner(
                    tone = Tone.Err,
                    modifier = Modifier.padding(horizontal = pad, vertical = 4.dp).testTag("routines_error"),
                    text = msg,
                    onDismiss = { error = null },
                )
            }
            if (routines.isEmpty()) {
                EmptyState(
                    modifier = Modifier.testTag("routines_empty"),
                    title = ROUTINES_EMPTY_TITLE,
                    text = "A routine starts a session with a persona on its own: \"every weekday at 9, check outdated dependencies and open a card if a major bump is pending\". Create one with New routine.",
                )
            } else {
                BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
                    val columns = if (maxWidth >= 1000.dp) 2 else 1
                    val stack = maxWidth / columns < 520.dp
                    LazyColumn(
                        Modifier.widthIn(max = if (columns == 2) 1200.dp else ReadingWidth).fillMaxSize().testTag("routines_list"),
                        contentPadding = PaddingValues(horizontal = pad, vertical = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        // Dos columnas si caben (escritorio ancho); en el móvil, una.
                        routines.chunked(columns).forEach { row ->
                            item(key = row.joinToString { it.id }) {
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                    row.forEach { routine ->
                                        RoutineCard(
                                            routine = routine,
                                            persona = personas.firstOrNull { it.id == routine.personaId },
                                            now = now,
                                            onEdit = { error = null; editing = draftFromRoutine(routine) },
                                            onToggle = { enabled -> toggleRoutine(routine, enabled) },
                                            onRunNow = { runNow(routine) },
                                            onToggleRuns = { toggleRuns(routine.id) },
                                            modifier = Modifier.weight(1f),
                                            stackBlocks = stack,
                                        )
                                    }
                                    repeat(columns - row.size) { Spacer(Modifier.weight(1f)) }
                                }
                            }
                            // El historial va justo debajo de su tarjeta, no al final de la lista.
                            selectedRunsId?.takeIf { id -> row.any { it.id == id } }?.let { id ->
                                item(key = "runs:$id") {
                                    RoutineRunsSection(
                                        routineId = id,
                                        routineName = routines.firstOrNull { it.id == id }?.name.orEmpty(),
                                        runs = runsByRoutine[id].orEmpty(),
                                        loading = loadingRuns,
                                        now = now,
                                        onOpenSession = onOpenSession,
                                        onClose = { selectedRunsId = null },
                                        sessions = sessions,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (wide) {
        val editorWidth = rememberPaneWidth(400.dp)
        Row(Modifier.fillMaxSize()) {
            listPane(Modifier.weight(1f))
            editing?.let { draft ->
                ResizablePane(editorWidth, HandleSide.Start) {
                    Box(Modifier.fillMaxSize().background(c.surface)) {
                        RoutineEditorContent(
                            draft = draft,
                            personas = personas,
                            recentFolders = recentFolders,
                            hubError = error,
                            onSave = ::saveDraft,
                            onDelete = ::deleteRoutine,
                            onDismiss = { editing = null },
                            modifier = Modifier.fillMaxHeight(),
                        )
                    }
                }
            }
        }
    } else {
        listPane(Modifier)
        editing?.let { draft ->
            BackHandlerCompat { editing = null }
            RoutineEditorSheet(
                draft = draft,
                personas = personas,
                recentFolders = recentFolders,
                hubError = error,
                onSave = ::saveDraft,
                onDelete = ::deleteRoutine,
                onDismiss = { editing = null },
            )
        }
    }
}
