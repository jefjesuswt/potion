package dev.potion.ui.sessions

import dev.potion.ui.components.folderName
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import dev.potion.shared.data.LooseSessionRepository
import dev.potion.shared.protocol.AGY
import dev.potion.shared.protocol.CLAUDE
import dev.potion.shared.protocol.LooseHistory
import dev.potion.shared.protocol.LooseHistoryMessage
import dev.potion.shared.protocol.LooseMessageRole
import dev.potion.shared.protocol.LooseRuntime
import dev.potion.shared.protocol.LooseRuntimeInfo
import dev.potion.shared.protocol.LooseSession
import dev.potion.shared.protocol.OPENCODE
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionEvent.UserMessage.Mode
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.transcript.TranscriptItem
import dev.potion.ui.chat.sessionLabel
import dev.potion.ui.components.PillSize
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import dev.potion.ui.environment.isNoEnvironment
import dev.potion.ui.persona.QUEUED_HINT
import dev.potion.ui.persona.label
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** Nombre legible de un runtime de sesión suelta. */
fun runtimeDisplayName(runtime: String?): String = when (runtime) {
    CLAUDE -> "Claude Code"
    OPENCODE -> "opencode"
    AGY -> "Antigravity"
    null, "" -> "Session"
    else -> runtime
}

/** Tono de la insignia de cada runtime. */
fun runtimeTone(runtime: String?): Tone = when (runtime) {
    CLAUDE -> Tone.Info
    OPENCODE -> Tone.Ok
    AGY -> Tone.Warn
    else -> Tone.Neutral
}

/**
 * Etiqueta de carpeta de una sesión: como [folderName], pero la carpeta de chats del hub (o una ruta vacía) se
 * muestra como «No environment». Para sesiones usa esta; para cualquier otra ruta, [folderName].
 */
fun shortFolder(path: String): String = when {
    isNoEnvironment(path) -> "No environment"
    else -> folderName(path)
}

/** Insignia compacta del runtime («Claude Code», «opencode», «Antigravity»). */
@Composable
fun LooseRuntimeBadge(runtime: String?, modifier: Modifier = Modifier) {
    StatusPill(
        text = runtimeDisplayName(runtime),
        tone = runtimeTone(runtime),
        // mergeDescendants evita que un ListRow clickable absorba el testTag en el árbol de accesibilidad/uiautomator.
        modifier = modifier.semantics(mergeDescendants = true) {}.testTag("loose_runtime_badge"),
        size = PillSize.Small,
    )
}

/** Sesiones sueltas de Potion (`kind: "loose"` o persona `loose-*`), filtradas por búsqueda. `personas` ya no decide nada. */
fun filterLoosePotionSessions(
    sessions: List<SessionSummary>,
    personas: List<PersonaSummary>,
    query: String,
): List<SessionSummary> {
    // Solo las sueltas de verdad: una sesión de persona que aún no está en la lista no es «Claude Code».
    val loose = sessions.filter { it.isLoose }
    val q = query.trim()
    if (q.isEmpty()) return loose
    fun String.hit() = contains(q, ignoreCase = true)
    return loose.filter { s ->
        sessionLabel(s).hit() || s.title.hit() || s.projectDir.hit() || runtimeDisplayName(s.effectiveRuntime).hit() ||
            plainPreview(s.preview.orEmpty()).hit()
    }
}

/** Subtítulo de una sesión suelta de Potion en la lista normal de conversaciones. */
internal fun looseRowPreview(s: SessionSummary): String = when {
    s.state == SessionState.Queued -> "Queued · $QUEUED_HINT"
    else -> s.preview?.let(::plainPreview)?.takeIf { it.isNotEmpty() }
        ?: listOf(shortFolder(s.projectDir), s.state.label()).filter { it.isNotEmpty() }.joinToString(" · ")
}

/** Texto con las rutas buscadas por runtime para el estado vacío. */
fun searchedPathsText(runtimes: List<LooseRuntimeInfo>, filter: LooseRuntime? = null): String? {
    val shown = if (filter == null) runtimes else runtimes.filter { it.runtime == filter }
    val lines = shown.mapNotNull { info ->
        val paths = info.searched.filter { it.isNotBlank() }
        if (paths.isEmpty()) null else "${info.name}: ${paths.joinToString(", ")}"
    }
    return lines.takeIf { it.isNotEmpty() }?.joinToString("\n")
}

/** Mensaje de historial de una sesión suelta listo para pintar (reutiliza [TranscriptItem]). */
sealed interface LooseReadEntry {
    val key: String
    data class Chat(val item: TranscriptItem) : LooseReadEntry {
        override val key: String get() = item.key
    }
    data class SystemNote(override val key: String, val text: String) : LooseReadEntry
}

fun looseHistoryEntries(history: LooseHistory): List<LooseReadEntry> =
    history.messages.mapIndexed { i, msg -> msg.toReadEntry(i) }

private fun LooseHistoryMessage.toReadEntry(index: Int): LooseReadEntry = when (role) {
    LooseMessageRole.User -> LooseReadEntry.Chat(TranscriptItem.User("lu:$index", text, Mode.Steer, at ?: 0L))
    LooseMessageRole.Assistant -> LooseReadEntry.Chat(TranscriptItem.Agent("la:$index", text, streaming = false, ts = at ?: 0L))
    LooseMessageRole.System -> LooseReadEntry.SystemNote("ls:$index", text)
}

/** Estado de la pantalla «Sessions» (descubrimiento y filtro por runtime). */
data class LooseSessionsUiState(
    val runtimes: List<LooseRuntimeInfo> = emptyList(),
    val sessions: List<LooseSession> = emptyList(),
    val filter: LooseRuntime? = null,
    /** [Machine.key] elegida, o null para todas. */
    val machineFilter: String? = null,
    val loading: Boolean = false,
    val error: String? = null,
) {
    val visibleSessions: List<LooseSession>
        get() = sessions.filter { s ->
            (filter == null || s.runtime == filter) && (machineFilter == null || (s.nodeId ?: MAIN_MACHINE_KEY) == machineFilter)
        }
}

/** Store de la pantalla «Sessions»: carga runtimes primero (rápido) y la lista sin bloquear la UI. */
class LooseSessionsStore(
    private val repo: LooseSessionRepository,
    private val scope: CoroutineScope,
) {
    private val _state = MutableStateFlow(LooseSessionsUiState())
    val state: StateFlow<LooseSessionsUiState> = _state.asStateFlow()
    private var loadJob: Job? = null

    fun reload() {
        loadJob?.cancel()
        loadJob = scope.launch {
            _state.update { it.copy(loading = true, error = null) }
            try {
                val runtimes = repo.runtimes()
                _state.update { current ->
                    val validFilter = current.filter?.takeIf { f -> runtimes.any { it.runtime == f } }
                    current.copy(runtimes = runtimes, filter = validFilter)
                }
                val list = repo.list()
                _state.update { it.copy(sessions = list, loading = false, error = null) }
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(loading = false, error = e.message ?: "Failed to load sessions.") }
            }
        }
    }

    fun selectMachine(key: String?) {
        _state.update { current -> current.copy(machineFilter = if (key != null && current.machineFilter == key) null else key) }
    }

    fun selectFilter(runtime: LooseRuntime?) {
        _state.update { current ->
            val next = if (runtime != null && current.filter == runtime) null else runtime
            current.copy(filter = next)
        }
    }
}
