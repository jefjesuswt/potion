package dev.potion.desktop

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.client.HubApi
import dev.potion.shared.data.BoardRepository
import dev.potion.shared.data.EnvironmentRepository
import dev.potion.shared.data.ModelRepository
import dev.potion.shared.data.PermissionRepository
import dev.potion.shared.data.QuestionRepository
import dev.potion.shared.data.QuotaRepository
import dev.potion.shared.data.SessionRepository
import dev.potion.shared.data.TranscriptRepository
import dev.potion.shared.protocol.Empty
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.shared.protocol.Request
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.chat.ChatDeps
import dev.potion.ui.chat.ChatScreen
import dev.potion.ui.components.LocalActions
import dev.potion.ui.components.rememberActionRunner
import dev.potion.ui.sessions.AgentTasksModel
import dev.potion.ui.sessions.AgentTasksScreen
import dev.potion.ui.sessions.HomeListActions
import dev.potion.ui.sessions.HomeListModel
import dev.potion.ui.sessions.MobileHome
import dev.potion.ui.sessions.PersonaGroup
import dev.potion.ui.sessions.agentTasks
import dev.potion.ui.sessions.mine
import dev.potion.ui.theme.PotionTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.serialization.builtins.ListSerializer
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals

/** Un hub mudo: el chat abre sin historial. */
private class SilentHub : HubApi {
    override val connection = MutableStateFlow<ConnectionState>(ConnectionState.Connected("test"))
    override val messages = MutableSharedFlow<HubMessage>(extraBufferCapacity = 64)

    @Suppress("UNCHECKED_CAST")
    override suspend fun <P, R> call(request: Request<P, R>, payload: P): R = when (request.type) {
        "session.history", "sessions.list", "permissions.pending", "models.list", "board.get", "questions.list" -> emptyList<Any>()
        else -> Empty
    } as R
}

/** Estados 1–6 de docs/features/chats-de-agentes.md con `protocol/examples/sessions.json`. */
@OptIn(ExperimentalTestApi::class)
class AgentTasksScreenTest {
    private val personas = ProtocolJson.decodeFromString(ListSerializer(PersonaSummary.serializer()), File("../../protocol/examples/personas.json").readText())
    private val sessions = ProtocolJson.decodeFromString(ListSerializer(SessionSummary.serializer()), File("../../protocol/examples/sessions.json").readText())
    private val review = SessionSummary(
        "s-review", "vera", "/home/user/coding/potion", "Review: Pantalla de login", SessionState.Idle,
        createdAt = 1, updatedAt = 2, startedBy = "review",
    )

    /** La portada y, al tocar «Agent tasks», la lista; al tocar una tarea, su chat. */
    @Composable
    private fun Home(sessions: List<SessionSummary>) {
        var tasksOpen by remember { mutableStateOf(false) }
        var opened by remember { mutableStateOf<SessionSummary?>(null) }
        val tasks = agentTasks(sessions)
        PotionTheme(dark = true) {
            CompositionLocalProvider(LocalActions provides rememberActionRunner(remember { SnackbarHostState() })) {
                Box(Modifier.size(412.dp, 1000.dp)) {
                    val chat = opened
                    when {
                        chat != null -> ChatScreen(chat, personas.first { it.id == chat.personaId }, remember { deps() }, connected = true)
                        tasksOpen -> AgentTasksScreen(AgentTasksModel(tasks, sessions, personas), onOpen = { opened = it }, onBack = { tasksOpen = false })
                        else -> MobileHome(
                            HomeListModel(PersonaGroup.build(personas, sessions.mine()), personas, agentTasks = tasks),
                            HomeListActions(onAgentTasks = { tasksOpen = true }), "", {}, {}, {}, {}, {},
                        )
                    }
                }
            }
        }
    }

    private fun deps(): ChatDeps {
        val hub = SilentHub()
        val scope = CoroutineScope(Dispatchers.Unconfined)
        return ChatDeps(
            SessionRepository(hub, scope), TranscriptRepository(hub, scope), PermissionRepository(hub, scope), ModelRepository(hub, scope),
            QuotaRepository(hub, scope), BoardRepository(hub, scope), EnvironmentRepository(hub), QuestionRepository(hub, scope),
            attachments = testAttachments(),
        )
    }

    private fun ComposeUiTest.shown(prefix: String, ids: List<String>): Set<String> =
        ids.filter { onAllNodes(hasTestTag(prefix + it)).fetchSemanticsNodes().isNotEmpty() }.toSet()

    private fun ComposeUiTest.homeRows(all: List<SessionSummary>) = shown("session_row_", all.map { it.id })
    private fun ComposeUiTest.taskRows(all: List<SessionSummary>) = shown("agent_task_row_", all.map { it.id })

    @Test fun estados1A3TuListaTareasYPorPersona() = runComposeUiTest {
        setContent { Home(sessions) }
        waitForIdle()
        // 1: solo tus dos chats; arriba «Agent tasks» con «1 running» (Kai · pantalla de login).
        assertEquals(setOf("s-ada-1", "s-kai-2"), homeRows(sessions))
        onNodeWithTag("agent_tasks").assertTextContains("Agent tasks").assertTextContains("1 running")

        // 2: las tres de Ada, cada una «from Ada».
        onNodeWithTag("agent_tasks").performClick()
        waitForIdle()
        onNodeWithTag("agent_tasks_list").assertExists()
        assertEquals(setOf("s-kai-1", "s-vera-1", "s-kai-3"), taskRows(sessions))
        listOf("s-kai-1", "s-vera-1", "s-kai-3").forEach { onNodeWithTag("agent_task_row_$it").assertTextContains("from Ada", substring = true) }

        // 3: chip «Vera» → solo «Vera · verificar login».
        onNode(hasText("Vera") and hasTestTag("agent_tasks_persona")).performClick()
        waitForIdle()
        assertEquals(setOf("s-vera-1"), taskRows(sessions))
    }

    @Test fun estado4DelHub() = runComposeUiTest {
        val all = sessions + review
        setContent { Home(all) }
        waitForIdle()
        assertEquals(setOf("s-ada-1", "s-kai-2"), homeRows(all))
        onNodeWithTag("agent_tasks").performClick()
        waitForIdle()
        onNodeWithTag("agent_task_row_s-review").assertTextContains("Review", substring = true)
    }

    @Test fun estado5AbrirUnaTareaDejaEscribir() = runComposeUiTest {
        setContent { Home(sessions) }
        waitForIdle()
        onNodeWithTag("agent_tasks").performClick()
        waitForIdle()
        onNodeWithTag("agent_task_row_s-kai-1").performClick()
        waitForIdle()
        onNodeWithTag("composer").assertIsEnabled()
        onNode(hasSetTextAction()).performTextInput("Usa el tema oscuro")
    }

    @Test fun estado6SinTareasNoHayFila() = runComposeUiTest {
        val mine = sessions.filter { it.isMine }
        setContent { Home(mine) }
        waitForIdle()
        assertEquals(setOf("s-ada-1", "s-kai-2"), homeRows(mine))
        onNodeWithTag("agent_tasks").assertDoesNotExist()
    }
}
