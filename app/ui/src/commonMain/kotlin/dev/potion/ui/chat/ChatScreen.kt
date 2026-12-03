package dev.potion.ui.chat

import dev.potion.ui.components.Banner
import dev.potion.ui.components.ReadingWidth
import dev.potion.ui.components.EmptyHint
import dev.potion.ui.components.Tone
import dev.potion.shared.protocol.PlanReview
import dev.potion.ui.plan.PlanCard
import androidx.compose.ui.platform.testTag
import dev.potion.ui.persona.QUEUED_HINT
import dev.potion.ui.persona.tone
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.potion.shared.data.ModelRepository
import dev.potion.shared.data.QuotaRepository
import dev.potion.shared.data.PermissionRepository
import dev.potion.shared.data.QuestionRepository
import dev.potion.shared.protocol.QuestionSetStatus
import dev.potion.shared.transcript.TranscriptItem
import androidx.compose.runtime.LaunchedEffect
import dev.potion.shared.data.SessionRepository
import dev.potion.shared.data.TranscriptRepository
import dev.potion.shared.protocol.CLAUDE
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.transcript.Transcript
import dev.potion.shared.data.BoardRepository
import dev.potion.shared.data.EnvironmentRepository
import dev.potion.shared.data.WorkspaceRepository
import dev.potion.shared.protocol.WorkspaceChanges
import dev.potion.shared.session.SessionActivity
import dev.potion.ui.board.GateRunCard
import dev.potion.ui.panel.GateLog
import dev.potion.ui.panel.finishedTurns
import dev.potion.ui.components.LocalActions
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.persona.toMascotState
import dev.potion.ui.sessions.runtimeDisplayName
import dev.potion.ui.theme.Potion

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
)

@Composable
fun ChatScreen(
    session: SessionSummary,
    persona: PersonaSummary?,
    deps: ChatDeps,
    connected: Boolean,
    modifier: Modifier = Modifier,
    /** Abre la salida de un gate que falló en el panel Terminal. */
    onOpenGateLog: (GateLog) -> Unit = {},
    /** El plan de la sesión, como tarjeta en el chat; "Review plan" lo abre en el panel. */
    plan: PlanReview? = null,
    onOpenPlan: () -> Unit = {},
    wide: Boolean = true,
    activity: SessionActivity? = null,
) {
    val actions = LocalActions.current
    val transcript by produceState(Transcript.Empty, session.id) {
        deps.transcripts.open(session.id).collect { value = it }
    }
    val pending by deps.permissions.pending.collectAsState()
    val models by deps.models.models.collectAsState()
    val quota by deps.quota.quota.collectAsState()
    val mine = pending.filter { it.sessionId == session.id }
    // Preguntas del agente (docs/features/clarify.md): las respondidas van en el sitio de su tool_use; las pendientes, al final.
    val questionSets by deps.questions.sets.collectAsState()
    LaunchedEffect(session.id) { runCatching { deps.questions.refresh(sessionId = session.id) } }
    val asked = questionSets.filter { it.sessionId == session.id }.sortedBy { it.createdAt }
    val toolIds = transcript.items.mapNotNullTo(HashSet()) { (it as? TranscriptItem.Tool)?.toolUseId }
    val inline = asked.filter { it.status != QuestionSetStatus.Pending && it.toolUseId in toolIds }.associateBy { it.toolUseId!! }
    val trailing = asked.filter { it.status == QuestionSetStatus.Pending || it.toolUseId !in toolIds }
    val answer = { setId: String, answers: Map<String, dev.potion.shared.protocol.QuestionAnswer> -> actions.run { deps.questions.answer(setId, answers) } }
    // Los gates de las tarjetas de esta sesión: el worker ve aquí por qué su tarjeta no entró en review.
    val cards by deps.board.cards.collectAsState()
    val gated = cards.filter { it.ownerSessionId == session.id && it.gateRun != null }
    val turns = finishedTurns(transcript)
    val changes by produceState<WorkspaceChanges?>(null, session.id, turns, connected) {
        if (connected && deps.workspace != null) {
            runCatching { deps.workspace.changes(session.id) }.onSuccess { value = it }
        }
    }
    val list = rememberLazyListState()
    val stick = rememberStickToBottom(list, session.id, listOf(transcript.items.size, mine.size, gated.size, trailing.size, transcript.items.lastOrNull(), plan?.status, activity))
    val agentName = persona?.name ?: if (session.isLoose) runtimeDisplayName(session.effectiveRuntime) else "The agent"
    val showThinking = !session.isLoose && (activity == SessionActivity.Thinking || activity == SessionActivity.Starting)

    Column(modifier.fillMaxSize()) {
        if (session.state == SessionState.Queued) {
            Box(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 8.dp), contentAlignment = Alignment.Center) {
                Banner(
                    tone = session.state.tone(),
                    modifier = Modifier.widthIn(max = ReadingWidth).testTag("queued_banner"),
                    title = "Queued",
                    text = QUEUED_HINT,
                    compact = true,
                )
            }
        }
        Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
            LazyColumn(
                state = list,
                modifier = Modifier.widthIn(max = ReadingWidth).fillMaxSize(),
                contentPadding = PaddingValues(horizontal = 20.dp, vertical = 16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (transcript.items.isEmpty() && mine.isEmpty() && !showThinking && session.state != SessionState.Queued) {
                    item { EmptyHint("No messages in this session yet.") }
                }
                items(transcript.items, key = { it.key }) { item ->
                    val set = (item as? TranscriptItem.Tool)?.let { inline[it.toolUseId] }
                    if (set != null) QuestionCard(set, persona, { answer(set.id, it) }) else TranscriptRow(item)
                }
                items(trailing, key = { "q:" + it.id }) { set -> QuestionCard(set, persona, { answer(set.id, it) }) }
                if (showThinking && activity != null) {
                    item(key = "thinking") {
                        ThinkingRow(persona, agentName, activity.toMascotState())
                    }
                }
                items(mine, key = { "p:" + it.requestId }) { req ->
                    PermissionCard(req, persona = persona, onRespond = { decision, remember ->
                        actions.run { deps.permissions.respond(req.requestId, decision, remember) }
                    })
                }
                plan?.let { p -> item(key = "plan:" + p.id) { PlanCard(p, onOpenPlan) } }
                items(gated, key = { "g:" + it.id }) { card -> 
                    GateRunCard(
                        card.gateRun!!, title = card.title,
                        onRerun = { g -> actions.run { deps.board.rerunGate(card.id, g) } },
                        onOpenLog = { step -> onOpenGateLog(GateLog("${card.title} · ${step.name}", step.output.orEmpty())) },
                        failures = card.gateFailures,
                    )
                }
            }
            // El estado del agente (y su mascota animada) ya sale en la cabecera: aquí solo el atajo al fondo.
            JumpToLatest(stick, writing = session.state.isBusy, Modifier.align(Alignment.BottomEnd).padding(end = 16.dp, bottom = 8.dp))
        }
        val runtime = session.effectiveRuntime ?: persona?.runtime ?: CLAUDE
        val agentRef = persona?.name ?: if (session.isLoose) runtimeDisplayName(session.effectiveRuntime) else "the agent"
        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Composer(
                agentName = agentName,
                busy = session.state.isBusy,
                // Una sesión detenida (o con error) se reanuda al escribirle: el hub la retoma con su runtime.
                enabled = connected && session.state != SessionState.Queued,
                placeholder = when {
                    !connected -> "Can't reach the hub"
                    session.state == SessionState.Queued -> "Queued · $QUEUED_HINT"
                    !session.state.isLive -> "Message to resume the session…"
                    session.state.isBusy -> "Message $agentRef to steer…"
                    else -> "Message $agentRef…"
                },
                onSend = { text, mode -> actions.run { deps.sessions.send(session.id, text, mode) } },
                onInterrupt = { actions.run { deps.sessions.interrupt(session.id) } },
                modifier = Modifier.widthIn(max = 720.dp),
                triggers = remember(session.projectDir, runtime) { chatTriggers(deps.environments, runtime, session.projectDir) },
            )
            ComposerFooter(
                settings = session.settings.let { if (it.model.isEmpty()) it.copy(model = persona?.model ?: "") else it },
                models = models,
                contextTokens = transcript.contextTokens,
                quota = quota,
                onChange = { s -> actions.run { deps.sessions.configure(session.id, s) } },
                enabled = connected,
                runtime = runtime,
                usage = { deps.quota.runtimeUsage(runtime) },
                environment = environmentLabel(session.projectDir, changes),
                compactEnvironment = !wide,
                modifier = Modifier.widthIn(max = 720.dp),
            )
        }
    }
}

@Composable
private fun ThinkingRow(persona: PersonaSummary?, agentName: String, state: dev.potion.ui.mascot.MascotState) {
    val look = PersonaLooks.of(persona)
    val mascotTag = persona?.id?.let { Modifier.testTag("mascot_$it") } ?: Modifier
    Row(
        Modifier.fillMaxWidth().padding(vertical = 4.dp).testTag("chat_thinking_row"),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        PersonaMascot(look, state, 28.dp, modifier = mascotTag, primary = look.primary)
        Text("$agentName is thinking…", style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted)
    }
}
