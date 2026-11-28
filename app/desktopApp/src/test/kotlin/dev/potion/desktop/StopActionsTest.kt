package dev.potion.desktop

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.client.HubApi
import dev.potion.shared.data.SessionRepository
import dev.potion.shared.data.TaskRepository
import dev.potion.shared.protocol.BackgroundTask
import dev.potion.shared.protocol.Empty
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.Request
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionStopPayload
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.protocol.TaskOutput
import dev.potion.shared.protocol.TaskOutputPayload
import dev.potion.shared.protocol.TaskStatus
import dev.potion.ui.chat.ChatHeader
import dev.potion.ui.components.LocalActions
import dev.potion.ui.components.rememberActionRunner
import dev.potion.ui.terminal.BackgroundTasksSection
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlin.test.Test
import kotlin.test.assertEquals

/** Hub falso que registra las órdenes de detener sesión y detener tarea. */
private class StopHub : HubApi {
    override val connection = MutableStateFlow<ConnectionState>(ConnectionState.Connected("test"))
    override val messages = MutableSharedFlow<HubMessage>(extraBufferCapacity = 64)
    val stoppedSessions = mutableListOf<String>()
    val stoppedTasks = mutableListOf<Pair<String, String>>()
    var tasks = listOf<BackgroundTask>()

    @Suppress("UNCHECKED_CAST")
    override suspend fun <P, R> call(request: Request<P, R>, payload: P): R = when (request.type) {
        "session.stop" -> Empty.also { stoppedSessions += (payload as SessionStopPayload).sessionId }
        "sessions.list" -> emptyList<Any>()
        "tasks.list" -> tasks
        "task.output" -> TaskOutput("listening on http://localhost:3000\n", false)
        "task.stop" -> {
            val p = payload as TaskOutputPayload
            stoppedTasks += p.sessionId to p.taskId
            tasks.first { it.sessionId == p.sessionId && it.taskId == p.taskId }.copy(status = TaskStatus.Stopped)
        }
        else -> Empty
    } as R
}

@OptIn(ExperimentalTestApi::class)
class StopActionsTest {
    @Test fun stopSessionSoloEnSesionesVivasYEnviaSessionStop() = runComposeUiTest {
        val hub = StopHub()
        val sessions = SessionRepository(hub, CoroutineScope(Dispatchers.Unconfined))
        val persona = PersonaSummary("ada", "Ada", "coordinador", "opus")
        var current by mutableStateOf(
            SessionSummary("s-live", "ada", "/code/potion", "Ada · work", SessionState.Running, createdAt = 1L, updatedAt = 1L),
        )

        setContent {
            PotionTheme(dark = true) {
                val actions = rememberActionRunner(remember { SnackbarHostState() })
                CompositionLocalProvider(LocalActions provides actions) {
                    Box(Modifier.size(640.dp, 80.dp).background(Potion.colors.bg)) {
                        ChatHeader(
                            session = current,
                            persona = persona,
                            siblings = listOf(current),
                            onSelectSession = {},
                            onNewSession = {},
                            onBack = null,
                            onStopSession = { actions.run { sessions.stop(current.id) } },
                        )
                    }
                }
            }
        }
        waitForIdle()
        onNodeWithTag("stop_session").assertIsDisplayed()
        onNodeWithContentDescription("Stop session", useUnmergedTree = true).assertIsDisplayed()
        onNodeWithTag("stop_session").performClick()
        waitForIdle()
        assertEquals(listOf("s-live"), hub.stoppedSessions)

        runOnIdle { current = current.copy(state = SessionState.Stopped) }
        waitForIdle()
        onNodeWithTag("stop_session").assertDoesNotExist()
    }

    @Test fun stopTaskSoloEnTareasRunningYEnviaTaskStop() = runComposeUiTest {
        val hub = StopHub().apply {
            tasks = listOf(
                BackgroundTask("s1", "t-run", "bun run dev", TaskStatus.Running, 1_000L),
                BackgroundTask("s1", "t-done", "bun test", TaskStatus.Completed, 1_000L, 2_000L),
            )
        }
        val scope = CoroutineScope(Dispatchers.Unconfined)
        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(320.dp, 300.dp).background(Potion.colors.bg)) {
                    BackgroundTasksSection(TaskRepository(hub, scope), SessionRepository(hub, scope))
                }
            }
        }
        waitUntil(timeoutMillis = 5_000) { runCatching { onNodeWithTag("task:t-run").assertExists() }.isSuccess }

        onNodeWithTag("task:t-run").performClick()
        waitForIdle()
        onNodeWithTag("task_output").assertIsDisplayed()
        onNodeWithTag("stop_task_btn").assertIsDisplayed()
        onNodeWithTag("stop_task_btn").performClick()
        waitForIdle()
        assertEquals(listOf("s1" to "t-run"), hub.stoppedTasks)
        onNodeWithTag("stop_task_btn").assertDoesNotExist()

        onNodeWithText("Close").performClick()
        waitForIdle()

        onNodeWithTag("task:t-done").performClick()
        waitForIdle()
        onNodeWithTag("task_output").assertIsDisplayed()
        onNodeWithTag("stop_task_btn").assertDoesNotExist()
    }
}
