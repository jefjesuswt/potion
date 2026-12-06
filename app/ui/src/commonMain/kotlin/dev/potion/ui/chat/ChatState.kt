package dev.potion.ui.chat

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import dev.potion.shared.data.AttachmentRepository
import dev.potion.shared.data.BoardRepository
import dev.potion.shared.data.CrewRepository
import dev.potion.shared.data.EnvironmentRepository
import dev.potion.shared.data.ModelRepository
import dev.potion.shared.data.PermissionRepository
import dev.potion.shared.data.QuestionRepository
import dev.potion.shared.data.QuotaRepository
import dev.potion.shared.data.SessionRepository
import dev.potion.shared.data.TranscriptRepository
import dev.potion.shared.data.WorkspaceRepository
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.ModelOption
import dev.potion.shared.protocol.PermissionDecision
import dev.potion.shared.protocol.PermissionRequest
import dev.potion.shared.protocol.QuestionAnswer
import dev.potion.shared.protocol.QuestionSet
import dev.potion.shared.protocol.QuestionSetStatus
import dev.potion.shared.protocol.Quota
import dev.potion.shared.protocol.RuntimeUsage
import dev.potion.shared.protocol.SendMode
import dev.potion.shared.protocol.SessionSettings
import dev.potion.shared.protocol.WorkspaceChanges
import dev.potion.shared.transcript.GroupedItem
import dev.potion.shared.transcript.ToolGroup
import dev.potion.shared.transcript.Transcript
import dev.potion.shared.transcript.TranscriptItem
import dev.potion.shared.transcript.groupTools
import dev.potion.ui.panel.finishedTurns
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/** Lo que el chat necesita del hub. */
class ChatDeps(
    val sessions: SessionRepository,
    val transcripts: TranscriptRepository,
    val permissions: PermissionRepository,
    val models: ModelRepository,
    val quota: QuotaRepository,
    val board: BoardRepository,
    val environments: EnvironmentRepository,
    val questions: QuestionRepository,
    val workspace: WorkspaceRepository? = null,
    /** Plan y subagentes de la sesión (la barra encima del compositor). */
    val crew: CrewRepository? = null,
    /** Subida de adjuntos del compositor (docs/decisions/0051 §4). */
    val attachments: AttachmentRepository,
)

/** Lo que pinta el chat de una sesión, ya filtrado para ella. */
data class ChatUiState(
    val transcript: Transcript = Transcript.Empty,
    /** Permisos que esperan respuesta en esta sesión. */
    val permissions: List<PermissionRequest> = emptyList(),
    /** Preguntas ya respondidas, en el sitio de su tool_use (por toolUseId). */
    val inlineQuestions: Map<String, QuestionSet> = emptyMap(),
    /** Pendientes: al final, sobre el compositor. */
    val trailingQuestions: List<QuestionSet> = emptyList(),
    /** Respondidas o caducadas sin tool_use en la conversación: entre los mensajes por fecha, no al final. */
    val historyQuestions: List<QuestionSet> = emptyList(),
    /** Tarjetas de esta sesión con gates: el worker ve aquí por qué su tarjeta no entró en review. */
    val gatedCards: List<Card> = emptyList(),
    /** Carpeta, rama y worktree para el pie (`session.changes`). */
    val changes: WorkspaceChanges? = null,
    val models: List<ModelOption> = emptyList(),
    val quota: Quota? = null,
)

/**
 * Reparte lo del hub para la sesión [sessionId]. Preguntas del agente (docs/features/clarify.md): las respondidas
 * van en el sitio de su tool_use; las pendientes, al final; las caducadas o respondidas sin tool_use, entre
 * los mensajes por fecha para no quedarse pegadas al final.
 */
fun chatUiState(
    sessionId: String,
    transcript: Transcript,
    pending: List<PermissionRequest>,
    questionSets: List<QuestionSet>,
    cards: List<Card>,
    changes: WorkspaceChanges?,
    models: List<ModelOption>,
    quota: Quota?,
): ChatUiState {
    val asked = questionSets.filter { it.sessionId == sessionId }.sortedBy { it.createdAt }
    val toolIds = transcript.items.mapNotNullTo(HashSet()) { (it as? TranscriptItem.Tool)?.toolUseId }
    return ChatUiState(
        transcript = transcript,
        permissions = pending.filter { it.sessionId == sessionId },
        inlineQuestions = asked.filter { it.status != QuestionSetStatus.Pending && it.toolUseId != null && it.toolUseId in toolIds }.associateBy { it.toolUseId!! },
        trailingQuestions = asked.filter { it.status == QuestionSetStatus.Pending },
        historyQuestions = asked.filter { it.status != QuestionSetStatus.Pending && (it.toolUseId == null || it.toolUseId !in toolIds) },
        gatedCards = cards.filter { it.ownerSessionId == sessionId && it.gateRun != null },
        changes = changes,
        models = models,
        quota = quota,
    )
}

/** Entrada del feed del chat: un mensaje o una pregunta ya resuelta intercalada por fecha. */
sealed interface ChatFeedEntry {
    val key: String
    data class Message(val item: TranscriptItem) : ChatFeedEntry {
        override val key get() = item.key
    }
    data class History(val set: QuestionSet) : ChatFeedEntry {
        override val key get() = "q:" + set.id
    }
}

/**
 * Intercala las preguntas resueltas sin tool_use ([history], ya por `createdAt`) entre los mensajes del
 * transcript por fecha, para que una caducada no se quede pegada al final cuando la conversación continúa.
 */
fun chatFeedEntries(transcript: Transcript, history: List<QuestionSet>): List<ChatFeedEntry> {
    if (history.isEmpty()) return transcript.items.map { ChatFeedEntry.Message(it) }
    val ordered = history.sortedBy { it.createdAt }
    val out = ArrayList<ChatFeedEntry>(transcript.items.size + ordered.size)
    var h = 0
    for (item in transcript.items) {
        while (h < ordered.size && ordered[h].createdAt <= item.ts) out += ChatFeedEntry.History(ordered[h++])
        out += ChatFeedEntry.Message(item)
    }
    while (h < ordered.size) out += ChatFeedEntry.History(ordered[h++])
    return out
}

/** El feed ya plegado para pintar: una entrada suelta o un grupo de herramientas del mismo tipo. */
sealed interface ChatFeedBlock {
    val key: String
    data class Entry(val entry: ChatFeedEntry) : ChatFeedBlock {
        override val key get() = entry.key
    }
    data class Tools(val group: ToolGroup) : ChatFeedBlock {
        override val key get() = group.key
    }
}

/**
 * Agrupa las herramientas seguidas del mismo tipo (docs/features/herramientas-en-el-chat.md).
 * Una herramienta con pregunta en línea pinta su [QuestionCard] y no se agrupa; una [History]
 * intercalada corta el grupo.
 */
fun groupChatFeed(feed: List<ChatFeedEntry>, inline: Map<String, QuestionSet> = emptyMap()): List<ChatFeedBlock> {
    if (feed.isEmpty()) return emptyList()
    val out = ArrayList<ChatFeedBlock>(feed.size)
    val pending = ArrayList<TranscriptItem.Tool>()
    var pendingKey: String? = null
    fun flush() {
        if (pending.isEmpty()) return
        if (pending.size == 1) out += ChatFeedBlock.Entry(ChatFeedEntry.Message(pending[0]))
        else out += ChatFeedBlock.Tools(ToolGroup(pendingKey!!, pending.toList()))
        pending.clear()
        pendingKey = null
    }
    for (entry in feed) {
        val tool = (entry as? ChatFeedEntry.Message)?.item as? TranscriptItem.Tool
        if (tool != null && inline[tool.toolUseId] == null) {
            if (pending.isNotEmpty() && pendingKey != tool.name) flush()
            if (pending.isEmpty()) pendingKey = tool.name
            pending += tool
        } else {
            flush()
            out += ChatFeedBlock.Entry(entry)
        }
    }
    flush()
    return out
}

/**
 * Estado del chat de una sesión, sin Compose: abre su conversación, pide sus preguntas al entrar, vuelve a pedir
 * los cambios del espacio de trabajo al acabar cada turno (o al reconectar) y expone [state]. Las órdenes van
 * al hub a través de sus repositorios. [close] para todo lo que lanzó.
 */
class ChatStateHolder(
    private val sessionId: String,
    private val deps: ChatDeps,
    parent: CoroutineScope,
    connected: Boolean,
) {
    private val job = SupervisorJob(parent.coroutineContext[Job])
    private val scope = CoroutineScope(parent.coroutineContext + job)
    private val connected = MutableStateFlow(connected)
    private val transcript = MutableStateFlow(Transcript.Empty)
    private val changes = MutableStateFlow<WorkspaceChanges?>(null)

    private val hubState = combine(transcript, deps.permissions.pending, deps.questions.sets, deps.board.cards, changes) { t, p, q, c, ch ->
        chatUiState(sessionId, t, p, q, c, ch, emptyList(), null)
    }

    val state: StateFlow<ChatUiState> = combine(hubState, deps.models.models, deps.quota.quota) { s, m, q -> s.copy(models = m, quota = q) }
        .stateIn(scope, SharingStarted.Eagerly, snapshot())

    init {
        scope.launch { deps.transcripts.open(sessionId).collect { transcript.value = it } }
        scope.launch { runCatching { deps.questions.refresh(sessionId = sessionId) } }
        scope.launch {
            combine(transcript, this@ChatStateHolder.connected) { t, on -> finishedTurns(t) to on }
                .distinctUntilChanged()
                .collectLatest { (_, on) -> if (on) refreshChanges() }
        }
    }

    fun setConnected(value: Boolean) {
        connected.value = value
    }

    fun close() = job.cancel()

    suspend fun send(text: String, mode: SendMode, attachments: List<String> = emptyList()) = deps.sessions.send(sessionId, text, mode, attachments)

    suspend fun interrupt() = deps.sessions.interrupt(sessionId)

    suspend fun configure(settings: SessionSettings) = deps.sessions.configure(sessionId, settings)

    suspend fun answer(setId: String, answers: Map<String, QuestionAnswer>) = deps.questions.answer(setId, answers)

    suspend fun respond(requestId: String, decision: PermissionDecision, remember: Boolean) = deps.permissions.respond(requestId, decision, remember)

    suspend fun rerunGate(cardId: String, gate: String) = deps.board.rerunGate(cardId, gate)

    suspend fun runtimeUsage(runtime: String): RuntimeUsage? = deps.quota.runtimeUsage(runtime)

    /** Lo que el compositor sugiere al escribir `@`, `/`… en esa carpeta y runtime. */
    fun triggers(runtime: String, projectDir: String) = chatTriggers(deps.environments, runtime, projectDir)

    private suspend fun refreshChanges() {
        val workspace = deps.workspace ?: return
        runCatching { workspace.changes(sessionId) }.onSuccess { changes.value = it }
    }

    private fun snapshot() = chatUiState(
        sessionId, transcript.value, deps.permissions.pending.value, deps.questions.sets.value, deps.board.cards.value,
        changes.value, deps.models.models.value, deps.quota.quota.value,
    )
}

/** Un [ChatStateHolder] por sesión, que se cierra al cambiar de sesión o salir del chat. */
@Composable
fun rememberChatState(sessionId: String, deps: ChatDeps, connected: Boolean): ChatStateHolder {
    val scope = rememberCoroutineScope()
    val holder = remember(sessionId, deps) { ChatStateHolder(sessionId, deps, scope, connected) }
    DisposableEffect(holder) { onDispose { holder.close() } }
    LaunchedEffect(holder, connected) { holder.setConnected(connected) }
    return holder
}
