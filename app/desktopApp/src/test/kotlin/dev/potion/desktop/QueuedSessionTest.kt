package dev.potion.desktop

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.size
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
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
import dev.potion.shared.protocol.Request
import dev.potion.shared.protocol.SessionEvent
import dev.potion.shared.protocol.SessionEvent.UserMessage.Mode
import dev.potion.shared.protocol.SessionEventEnvelope
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionStopPayload
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.chat.ChatDeps
import dev.potion.ui.chat.ChatHeader
import dev.potion.ui.chat.ChatScreen
import dev.potion.ui.components.LocalActions
import dev.potion.ui.components.rememberActionRunner
import dev.potion.ui.sessions.MobileHome
import dev.potion.ui.sessions.PersonaGroup
import dev.potion.ui.theme.PotionTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

private class QueuedHub(private val history: List<SessionEventEnvelope>) : HubApi {
    override val connection = MutableStateFlow<ConnectionState>(ConnectionState.Connected("test"))
    override val messages = MutableSharedFlow<HubMessage>(extraBufferCapacity = 64)
    val stopped = mutableListOf<String>()

    @Suppress("UNCHECKED_CAST")
    override suspend fun <P, R> call(request: Request<P, R>, payload: P): R = when (request.type) {
        "session.history" -> history
        "session.stop" -> Empty.also { stopped += (payload as SessionStopPayload).sessionId }
        "sessions.list", "permissions.pending", "models.list", "board.get", "questions.list" -> emptyList<Any>()
        else -> Empty
    } as R
}

@OptIn(ExperimentalTestApi::class)
class QueuedSessionTest {
    private val persona = PersonaSummary("kai", "Kai", "worker", "sonnet")
    private val session = SessionSummary(
        id = "s-queued",
        personaId = "kai",
        projectDir = "/code/potion",
        title = "Kai · Fix tests",
        state = SessionState.Queued,
        preview = "Run `./gradlew test` please",
        createdAt = 1_000L,
        updatedAt = 2_000L,
    )

    @Test fun chatEnColaMuestraTuBurbujaCabeceraBannerStopYCompositorDesactivado() = runComposeUiTest {
        val hub = QueuedHub(
            listOf(SessionEventEnvelope(1L, session.id, 1_500L, SessionEvent.UserMessage("Run `./gradlew test` please", Mode.Queue))),
        )
        val scope = CoroutineScope(Dispatchers.Unconfined)
        val deps = ChatDeps(
            sessions = SessionRepository(hub, scope),
            transcripts = TranscriptRepository(hub, scope),
            permissions = PermissionRepository(hub, scope),
            models = ModelRepository(hub, scope),
            quota = QuotaRepository(hub, scope),
            board = BoardRepository(hub, scope),
            environments = EnvironmentRepository(hub),
            questions = QuestionRepository(hub, scope),
        )

        setContent {
            PotionTheme(dark = true) {
                val actions = rememberActionRunner(remember { SnackbarHostState() })
                CompositionLocalProvider(LocalActions provides actions) {
                    Column(Modifier.size(800.dp, 640.dp)) {
                        ChatHeader(
                            session = session,
                            persona = persona,
                            siblings = listOf(session),
                            onSelectSession = {},
                            onNewSession = {},
                            onBack = null,
                            onStopSession = { actions.run { deps.sessions.stop(session.id) } },
                        )
                        ChatScreen(session, persona, deps, connected = true)
                    }
                }
            }
        }
        waitForIdle()

        // Tu primera burbuja se ve en el chat.
        onNodeWithText("Run", substring = true).assertIsDisplayed()
        // Cabecera y banner explican el estado en cola.
        onNodeWithTag("session_state_pill").assertIsDisplayed()
        assertEquals("Queued", onNodeWithTag("session_state_pill").fetchSemanticsNode().config[SemanticsProperties.Text].first().text)
        onNodeWithTag("queued_banner").assertIsDisplayed()
        onNodeWithText("Starts when a slot frees up").assertIsDisplayed()
        onNodeWithText("Queued · Starts when a slot frees up").assertIsDisplayed()
        // El compositor está desactivado con la explicación y el botón de envío deshabilitado.
        onNodeWithTag("composer").assertIsNotEnabled()
        onNodeWithContentDescription("Send").assertIsNotEnabled()
        // El botón de parar sigue disponible para cancelar la sesión en cola.
        onNodeWithTag("stop_session").assertIsDisplayed().performClick()
        waitForIdle()
        assertEquals(listOf(session.id), hub.stopped)
    }

    @Test fun filaEnPortadaMuestraQueuedYExplicacion() = runComposeUiTest {
        val groups = PersonaGroup.build(listOf(persona), listOf(session))
        setContent {
            PotionTheme(dark = true) {
                Column(Modifier.size(412.dp, 720.dp)) {
                    MobileHome(
                        groups = groups,
                        personas = listOf(persona),
                        search = "",
                        onSearch = {},
                        pendingBySession = emptyMap(),
                        attention = {},
                        fab = {},
                        onSettings = {},
                        onArtifacts = {},
                        onNewChat = {},
                        onNewPersona = {},
                        onNewDebate = {},
                        debates = emptyList(),
                        onOpenDebate = {},
                        onEditPersona = {},
                        onSelect = {},
                    )
                }
            }
        }
        waitForIdle()
        onNodeWithText("Queued · Starts when a slot frees up").assertIsDisplayed()
        assertTrue(onAllNodes(hasSetTextAction()).fetchSemanticsNodes().isEmpty())
    }
}
