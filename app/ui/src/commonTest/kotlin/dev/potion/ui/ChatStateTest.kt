package dev.potion.ui

import dev.potion.shared.client.ConnectionState
import dev.potion.shared.client.HubApi
import dev.potion.shared.data.AttachmentRepository
import dev.potion.shared.data.BoardRepository
import dev.potion.shared.data.EnvironmentRepository
import dev.potion.shared.data.ModelRepository
import dev.potion.shared.data.PermissionRepository
import dev.potion.shared.data.QuestionRepository
import dev.potion.shared.data.QuotaRepository
import dev.potion.shared.data.SessionRepository
import dev.potion.shared.data.TranscriptRepository
import dev.potion.shared.data.WorkspaceRepository
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.AttachmentInfo
import dev.potion.shared.protocol.AttachmentKind
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.GateRun
import dev.potion.shared.protocol.GateStatus
import dev.potion.shared.protocol.GateStep
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.PermissionRequest
import dev.potion.shared.protocol.QuestionSet
import dev.potion.shared.protocol.QuestionSetStatus
import dev.potion.shared.protocol.QuestionSource
import dev.potion.shared.protocol.Request
import dev.potion.shared.protocol.Requests
import dev.potion.shared.protocol.SessionEvent
import dev.potion.shared.protocol.SessionEventEnvelope
import dev.potion.shared.protocol.Usage
import dev.potion.shared.protocol.WorkspaceChanges
import dev.potion.ui.chat.ChatDeps
import dev.potion.ui.chat.ChatFeedBlock
import dev.potion.ui.chat.ChatFeedEntry
import dev.potion.ui.chat.ChatStateHolder
import dev.potion.ui.chat.chatFeedEntries
import dev.potion.ui.chat.chatUiState
import dev.potion.ui.chat.groupChatFeed
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlin.test.Test
import kotlin.test.assertEquals

private class FakeChatHub : HubApi {
    // Desconectado: los repositorios no piden nada al arrancar; solo lo que pide el chat.
    override val connection = MutableStateFlow<ConnectionState>(ConnectionState.Disconnected("test", 1_000))
    override val messages = MutableSharedFlow<HubMessage>(extraBufferCapacity = 16)
    var changesCalls = 0
    var questions: List<QuestionSet> = emptyList()

    @Suppress("UNCHECKED_CAST")
    override suspend fun <P, R> call(request: Request<P, R>, payload: P): R = when (request) {
        Requests.SessionHistory -> listOf(
            SessionEventEnvelope(1, "s1", 1, SessionEvent.ToolUse("t1", "AskUserQuestion", "ask")),
            SessionEventEnvelope(2, "s1", 2, SessionEvent.TurnEnd(SessionEvent.TurnEnd.Outcome.Success, 1, 0.0, Usage(0, 0, 0, 0))),
        ) as R
        Requests.QuestionsList -> questions as R
        Requests.SessionChanges -> WorkspaceChanges("/code/potion", isGit = true, branch = "main").also { changesCalls++ } as R
        else -> error("unexpected ${request.type}")
    }
}

class ChatStateTest {
    private fun set(id: String, sessionId: String, status: QuestionSetStatus, toolUseId: String?, createdAt: Long = 1) =
        QuestionSet(id, sessionId, "kai", QuestionSource.Ask, toolUseId, questions = emptyList(), status = status, createdAt = createdAt)

    private fun permission(id: String, sessionId: String) =
        PermissionRequest(id, sessionId, "kai", "Bash", inputSummary = "ls", canRemember = false, createdAt = 1)

    private fun card(id: String, owner: String) = Card(
        id, "/code/potion", "Card $id", "", status = CardStatus.InProgress, ownerSessionId = owner, assignees = emptyList(),
        evidence = emptyList(), verdicts = emptyList(), comments = emptyList(),
        gateRun = GateRun(GateStatus.Failed, steps = listOf(GateStep("tests", GateStatus.Failed)), startedAt = 1), createdAt = 1, updatedAt = 1,
    )

    @Test fun repartePreguntasPermisosYGatesDeLaSesionYPideLosCambiosAlTerminarTurno() {
        val hub = FakeChatHub()
        hub.questions = listOf(
            set("answered", "s1", QuestionSetStatus.Answered, "t1"),
            set("pending", "s1", QuestionSetStatus.Pending, "t2"),
            set("other", "s2", QuestionSetStatus.Pending, null),
        )
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)
        try {
            val deps = ChatDeps(
                SessionRepository(hub, scope), TranscriptRepository(hub, scope), PermissionRepository(hub, scope),
                ModelRepository(hub, scope), QuotaRepository(hub, scope), BoardRepository(hub, scope),
                EnvironmentRepository(hub), QuestionRepository(hub, scope), WorkspaceRepository(hub),
                attachments = AttachmentRepository({ _, _, _, name, mime, bytes -> AttachmentInfo("a-$name", name, mime, bytes.size.toLong(), AttachmentKind.Image) }, { "http://test/" }, { "t" }),
            )
            val holder = ChatStateHolder("s1", deps, scope, connected = true)
            hub.messages.tryEmit(HubMessage.PermissionRequested(permission("p1", "s1")))
            hub.messages.tryEmit(HubMessage.PermissionRequested(permission("p2", "s2")))
            hub.messages.tryEmit(HubMessage.BoardChanged(card("c1", "s1")))
            hub.messages.tryEmit(HubMessage.BoardChanged(card("c2", "s2")))

            val ui = holder.state.value
            assertEquals(setOf("t1"), ui.inlineQuestions.keys)
            assertEquals(listOf("pending"), ui.trailingQuestions.map { it.id })
            assertEquals(listOf("p1"), ui.permissions.map { it.requestId })
            assertEquals(listOf("c1"), ui.gatedCards.map { it.id })
            assertEquals("main", ui.changes?.branch)
            val calls = hub.changesCalls

            // Sin hub no se piden cambios; al volver, sí.
            holder.setConnected(false)
            assertEquals(calls, hub.changesCalls)
            holder.setConnected(true)
            assertEquals(calls + 1, hub.changesCalls)

            // Cerrado, deja de seguir al hub.
            holder.close()
            hub.messages.tryEmit(HubMessage.PermissionRequested(permission("p3", "s1")))
            assertEquals(listOf("p1"), holder.state.value.permissions.map { it.requestId })
        } finally {
            scope.cancel()
        }
    }

    @Test fun caducadaSinToolNoVaAlFinalYSoloQuedanPendientesAlFinal() {
        val expired = set("exp", "s1", QuestionSetStatus.Expired, null, createdAt = 10)
        val answeredOrphan = set("ans", "s1", QuestionSetStatus.Answered, "t-missing", createdAt = 12)
        val pending = set("pend", "s1", QuestionSetStatus.Pending, null, createdAt = 11)
        val transcript = dev.potion.shared.transcript.Transcript(
            listOf(
                dev.potion.shared.transcript.TranscriptItem.User("s:1", "hola", SessionEvent.UserMessage.Mode.Steer, 5),
                dev.potion.shared.transcript.TranscriptItem.User("s:2", "sigue", SessionEvent.UserMessage.Mode.Steer, 20),
            )
        )
        val ui = chatUiState("s1", transcript, emptyList(), listOf(expired, answeredOrphan, pending), emptyList(), null, emptyList(), null)
        assertEquals(listOf("pend"), ui.trailingQuestions.map { it.id })
        assertEquals(listOf("exp", "ans"), ui.historyQuestions.map { it.id })
        assertEquals(emptyMap(), ui.inlineQuestions)

        val feed = chatFeedEntries(transcript, ui.historyQuestions)
        assertEquals(
            listOf("s:1", "q:exp", "q:ans", "s:2"),
            feed.map { it.key },
        )
        assertEquals("exp", (feed[1] as ChatFeedEntry.History).set.id)
    }

    @Test fun agrupaHerramientasSeguidasYRespetaPreguntasEnLinea() {
        fun tool(id: String, name: String) =
            dev.potion.shared.transcript.TranscriptItem.Tool(id, name, "$name $id", result = "ok", ts = 0)
        val feed = listOf(
            ChatFeedEntry.Message(tool("t1", "Bash")),
            ChatFeedEntry.Message(tool("t2", "Bash")),
            ChatFeedEntry.Message(tool("t3", "Edit")),
        )
        val grouped = groupChatFeed(feed)
        assertEquals(2, grouped.size)
        val first = (grouped[0] as ChatFeedBlock.Tools).group
        assertEquals(listOf("t1", "t2"), first.tools.map { it.toolUseId })
        assertEquals("t3", ((grouped[1] as ChatFeedBlock.Entry).entry as ChatFeedEntry.Message).let { (it.item as dev.potion.shared.transcript.TranscriptItem.Tool).toolUseId })

        // Con pregunta en línea no se agrupa: pinta su QuestionCard.
        val inline = mapOf("t2" to set("q", "s1", QuestionSetStatus.Answered, "t2"))
        val split = groupChatFeed(feed.take(2), inline)
        assertEquals(2, split.size)
        assertEquals(true, split.all { it is ChatFeedBlock.Entry })
    }
}
