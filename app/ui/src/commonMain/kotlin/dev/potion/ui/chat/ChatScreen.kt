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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.potion.shared.transcript.GroupedItem
import dev.potion.shared.transcript.TranscriptItem
import dev.potion.shared.protocol.CLAUDE
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.session.SessionActivity
import dev.potion.ui.board.GateRunCard
import dev.potion.ui.panel.GateLog
import dev.potion.ui.components.LocalActions
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.persona.toMascotState
import dev.potion.ui.sessions.runtimeDisplayName
import dev.potion.ui.sessions.machineOf
import dev.potion.ui.sessions.offlineComposerText
import dev.potion.shared.data.AttachmentTarget
import dev.potion.shared.protocol.NodeSummary
import dev.potion.ui.theme.Potion
import dev.potion.ui.crew.CrewBandHost
import dev.potion.ui.crew.rememberSessionCrew

@Composable
fun ChatScreen(
    session: SessionSummary,
    persona: PersonaSummary?,
    deps: ChatDeps,
    connected: Boolean,
    modifier: Modifier = Modifier,
    /** Capacidades del `welcome` del hub (`attachments`, `voice`); hub viejo = conjunto vacío. */
    capabilities: Set<String> = emptySet(),
    /** Abre la salida de un gate que falló en el panel Terminal. */
    onOpenGateLog: (GateLog) -> Unit = {},
    /** El plan de la sesión, como tarjeta en el chat; "Review plan" lo abre en el panel. */
    plan: PlanReview? = null,
    onOpenPlan: () -> Unit = {},
    wide: Boolean = true,
    activity: SessionActivity? = null,
    nodes: List<NodeSummary> = emptyList(),
    /** Todas las personas: para el nombre de otro agente que escribe en esta sesión. */
    personas: List<PersonaSummary> = emptyList(),
) {
    val actions = LocalActions.current
    val machine = machineOf(session.nodeId, nodes)
    val holder = rememberChatState(session.id, deps, connected)
    val ui by holder.state.collectAsState()
    val transcript = ui.transcript
    val mine = ui.permissions
    val inline = ui.inlineQuestions
    val trailing = ui.trailingQuestions
    val history = ui.historyQuestions
    val gated = ui.gatedCards
    val answer = { setId: String, answers: Map<String, dev.potion.shared.protocol.QuestionAnswer> -> actions.run { holder.answer(setId, answers) } }
    val list = rememberLazyListState()
    val feed = remember(transcript, history, inline) { groupChatFeed(chatFeedEntries(transcript, history), inline) }
    val stick = rememberStickToBottom(list, session.id, listOf(transcript.items.size, mine.size, gated.size, trailing.size, history.size, transcript.items.lastOrNull(), plan?.status, activity))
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
                if (feed.isEmpty() && trailing.isEmpty() && mine.isEmpty() && !showThinking && session.state != SessionState.Queued) {
                    item { EmptyHint("No messages in this session yet.") }
                }
                items(feed, key = { it.key }) { block ->
                    when (block) {
                        is ChatFeedBlock.Entry -> when (val entry = block.entry) {
                            is ChatFeedEntry.History -> QuestionCard(entry.set, persona, { answer(entry.set.id, it) })
                            is ChatFeedEntry.Message -> {
                                val item = entry.item
                                val set = (item as? TranscriptItem.Tool)?.let { inline[it.toolUseId] }
                                if (set != null) QuestionCard(set, persona, { answer(set.id, it) }) else TranscriptRow(item, personas)
                            }
                        }
                        is ChatFeedBlock.Tools -> GroupedTranscriptRow(GroupedItem.Group(block.group))
                    }
                }
                items(trailing, key = { "q:" + it.id }) { set -> QuestionCard(set, persona, { answer(set.id, it) }) }
                if (showThinking && activity != null) {
                    item(key = "thinking") {
                        ThinkingRow(persona, agentName, activity.toMascotState())
                    }
                }
                items(mine, key = { "p:" + it.requestId }) { req ->
                    PermissionCard(req, persona = persona, onRespond = { decision, remember ->
                        actions.run { holder.respond(req.requestId, decision, remember) }
                    })
                }
                plan?.let { p -> item(key = "plan:" + p.id) { PlanCard(p, onOpenPlan) } }
                items(gated, key = { "g:" + it.id }) { card -> 
                    GateRunCard(
                        card.gateRun!!, title = card.title,
                        onRerun = { g -> actions.run { holder.rerunGate(card.id, g) } },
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
            val crew = rememberSessionCrew(deps.crew, session.id, connected)
            CrewBandHost(crew, PersonaLooks.of(persona), Modifier.widthIn(max = 720.dp).padding(bottom = 8.dp))
            val draft = rememberAttachments(AttachmentTarget.Session(session.id), deps.attachments)
            val pick = rememberAttachmentPicker { draft.add(it) }
            // Estado 25: sin la capacidad, el "+" no se pinta. Estado 24: en nodo, desactivado.
            val composerAttachments = if ("attachments" in capabilities) {
                ComposerAttachments(draft, nodeSession = session.nodeId != null, onPick = { pick?.invoke() })
            } else null
            Composer(
                agentName = agentName,
                busy = session.state.isBusy,
                // Una sesión detenida (o con error) se reanuda al escribirle: el hub la retoma con su runtime.
                enabled = connected && machine.online && session.state != SessionState.Queued,
                placeholder = when {
                    !connected -> "Can't reach the hub"
                    !machine.online -> offlineComposerText(machine.name)
                    session.state == SessionState.Queued -> "Queued · $QUEUED_HINT"
                    !session.state.isLive -> "Message to resume the session…"
                    session.state.isBusy -> "Message $agentRef to steer…"
                    else -> "Message $agentRef…"
                },
                onSend = { text, mode -> actions.run { holder.send(text, mode, draft.uploadedIds); draft.markSent() } },
                onInterrupt = { actions.run { holder.interrupt() } },
                modifier = Modifier.widthIn(max = 720.dp),
                triggers = remember(session.projectDir, runtime) { holder.triggers(runtime, session.projectDir) },
                attachments = composerAttachments,
            )
            ComposerFooter(
                settings = session.settings.let { if (it.model.isEmpty()) it.copy(model = persona?.model ?: "") else it },
                models = ui.models,
                contextTokens = transcript.contextTokens,
                quota = ui.quota,
                onChange = { s -> actions.run { holder.configure(s) } },
                enabled = connected,
                runtime = runtime,
                usage = { holder.runtimeUsage(runtime) },
                environment = environmentLabel(session.projectDir, ui.changes),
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
