package dev.potion.desktop

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.material3.SnackbarHostState
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.onAllNodesWithTag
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
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.Request
import dev.potion.shared.protocol.Requests
import dev.potion.shared.protocol.SessionEventEnvelope
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.session.SessionActivity
import dev.potion.shared.session.WorkKind
import dev.potion.ui.chat.ChatDeps
import dev.potion.ui.chat.ChatHeader
import dev.potion.ui.chat.ChatScreen
import dev.potion.ui.components.LocalActions
import dev.potion.ui.components.rememberActionRunner
import dev.potion.ui.mascot.LocalMascotClock
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.mascot.MascotClock
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.mascot.rememberMascotClock
import dev.potion.ui.sessions.MobileHome
import dev.potion.ui.sessions.PersonaGroup
import dev.potion.ui.sessions.SessionList
import dev.potion.ui.settings.HubInfo
import dev.potion.ui.settings.KnowledgeAccess
import dev.potion.ui.settings.SettingsPane
import dev.potion.ui.settings.SettingsSection
import dev.potion.ui.settings.SettingsSectionContent
import dev.potion.ui.theme.PotionTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import java.io.File
import kotlin.io.path.createTempDirectory
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * Verificación de UI Compose para `docs/features/mascotas-animadas.md`:
 * - test tags `mascot_activity` en portada móvil, sidebar y cabecera de chat;
 * - ajuste `reduce_motion_toggle` persistido en disco;
 * - un solo [MascotClock] compartido y mascotas `Stopped` / fuera de pantalla sin animar.
 */
@OptIn(ExperimentalTestApi::class)
class MascotActivityUiTest {
    private val ada = PersonaSummary("ada", "Ada", "coordinador", "opus", color = "teal", shape = "flask")
    private val kai = PersonaSummary("kai", "Kai", "worker", "sonnet", color = "azure", shape = "circle")

    private fun session(id: String, personaId: String, state: SessionState) = SessionSummary(
        id = id, personaId = personaId, projectDir = "/tmp/p", title = "Task $id",
        state = state, createdAt = 1_000, updatedAt = 2_000,
    )

    @Test
    fun mobileHomeSidebarAndChatHeaderExposeLiveMascotActivityTags() = runComposeUiTest {
        val s1 = session("s1", "ada", SessionState.Running)
        val s2 = session("s2", "kai", SessionState.Running)
        val groups = PersonaGroup.build(listOf(ada, kai), listOf(s1, s2))
        var activityMap by mutableStateOf<Map<String, SessionActivity>>(
            mapOf("s1" to SessionActivity.Thinking, "s2" to SessionActivity.Working(WorkKind.Reading)),
        )

        setContent {
            PotionTheme(dark = true) {
                val clock = rememberMascotClock()
                CompositionLocalProvider(LocalMascotClock provides clock) {
                    Column(Modifier.size(420.dp, 760.dp)) {
                        ChatHeader(
                            session = s1, persona = ada, siblings = listOf(s1),
                            onSelectSession = {}, onNewSession = {}, onBack = null,
                            activity = activityMap["s1"], activities = activityMap,
                        )
                        MobileHome(
                            groups = groups, personas = listOf(ada, kai), search = "", onSearch = {},
                            pendingBySession = emptyMap(), attention = {}, fab = {},
                            onSettings = {}, onArtifacts = {}, onNewChat = {}, onNewPersona = {},
                            onNewDebate = {}, debates = emptyList(), onOpenDebate = {},
                            onEditPersona = {}, onSelect = {}, activities = activityMap,
                        )
                    }
                }
            }
        }
        waitForIdle()

        onNodeWithTag("session_row_s1").assertIsDisplayed()
        onNodeWithTag("session_row_s2").assertIsDisplayed()
        val initialNodes = onAllNodesWithTag("mascot_activity", useUnmergedTree = true).fetchSemanticsNodes()
        assertTrue(initialNodes.count { hasStateDescription("thinking").matches(it) } >= 2, "header + row thinking")
        assertTrue(initialNodes.any { hasStateDescription("working:reading").matches(it) }, "row working:reading")

        // Transición a Writing y Working(Editing).
        activityMap = mapOf("s1" to SessionActivity.Writing, "s2" to SessionActivity.Working(WorkKind.Editing))
        waitForIdle()
        val nextNodes = onAllNodesWithTag("mascot_activity", useUnmergedTree = true).fetchSemanticsNodes()
        assertTrue(nextNodes.count { hasStateDescription("writing").matches(it) } >= 2, "header + row writing")
        assertTrue(nextNodes.any { hasStateDescription("working:editing").matches(it) }, "row working:editing")
    }

    @Test
    fun sidebarHeadlineAndSessionRowReflectActivity() = runComposeUiTest {
        val s1 = session("s1", "ada", SessionState.Running)
        val groups = PersonaGroup.build(listOf(ada), listOf(s1))

        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(320.dp, 400.dp)) {
                    SessionList(
                        groups = groups, expanded = setOf("ada"), selectedSessionId = "s1",
                        draftPersonaId = null, pendingBySession = emptyMap(),
                        onPersonaTap = {}, onNewSession = {}, onSelect = {},
                        activities = mapOf("s1" to SessionActivity.Working(WorkKind.Running)),
                    )
                }
            }
        }
        waitForIdle()

        onNodeWithTag("persona_row-0").assertIsDisplayed()
        onNodeWithTag("session_row_s1").assertIsDisplayed()
        val nodes = onAllNodesWithTag("mascot_activity", useUnmergedTree = true).fetchSemanticsNodes()
        assertEquals(2, nodes.count { hasStateDescription("working:running").matches(it) })
    }

    @Test
    fun reduceMotionTogglePersistsInFileStore() = runComposeUiTest {
        val dir = createTempDirectory("potion-reduce-motion-test").toFile()
        try {
            val file = File(dir, "reduce-motion")
            val store = FileReduceMotionStore(file)
            assertFalse(store.load())

            setContent {
                var reduced by remember { mutableStateOf(store.load()) }
                PotionTheme(dark = true) {
                    Box(Modifier.size(960.dp, 640.dp)) {
                        SettingsPane(SettingsSection.General) { section ->
                            SettingsSectionContent(
                                section, listOf(ada), emptyList(),
                                HubInfo("ws://127.0.0.1:7317/ws", ConnectionState.Connected("1.0")),
                                KnowledgeAccess({ "" }, {}),
                                reduceMotion = reduced,
                                onSetReduceMotion = { store.save(it); reduced = it },
                            )
                        }
                    }
                }
            }
            waitForIdle()

            onNodeWithText("Reduce motion").assertIsDisplayed()
            onNodeWithTag("reduce_motion_toggle").performClick()
            waitForIdle()
            assertTrue(FileReduceMotionStore(file).load())

            onNodeWithTag("reduce_motion_toggle").performClick()
            waitForIdle()
            assertFalse(FileReduceMotionStore(file).load())
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun sharedClockSkipsStoppedAndOffscreenLazyColumnMascots() = runComposeUiTest {
        var clockRef: MascotClock? = null
        var showStoppedOnly by mutableStateOf(true)

        setContent {
            val clock = rememberMascotClock()
            clockRef = clock
            CompositionLocalProvider(LocalMascotClock provides clock) {
                if (showStoppedOnly) {
                    Mascot("flask", "teal", MascotState.Stopped, 36.dp)
                } else {
                    // 20 mascotas en una lista de 180 dp de alto: la mayoría quedan fuera de pantalla.
                    LazyColumn(Modifier.size(200.dp, 180.dp)) {
                        items((0 until 20).toList(), key = { it }) {
                            Box(Modifier.fillMaxWidth().height(80.dp)) {
                                Mascot("flask", "teal", MascotState.Idle, 40.dp)
                            }
                        }
                    }
                }
            }
        }
        waitForIdle()

        // Una mascota Stopped no pide frames al reloj compartido.
        assertEquals(0, clockRef?.activeCount)

        // En LazyColumn de 180 dp con filas de 80 dp solo se animan las visibles, nunca las 20.
        showStoppedOnly = false
        waitForIdle()
        val active = clockRef?.activeCount ?: -1
        assertTrue(active in 1..6, "esperaba solo las mascotas visibles animando, pero activeCount=$active")
    }

    @Test
    fun chatThinkingRowAppearsOnThinkingAndHidesOnWriting() = runComposeUiTest {
        val messages = MutableSharedFlow<HubMessage>(extraBufferCapacity = 16)
        val fakeHub = object : HubApi {
            override val connection = MutableStateFlow<ConnectionState>(ConnectionState.Connected("0.28.0", "0.1.0"))
            override val messages = messages
            @Suppress("UNCHECKED_CAST")
            override suspend fun <P, R> call(request: Request<P, R>, payload: P): R = when (request) {
                Requests.SessionHistory -> emptyList<SessionEventEnvelope>() as R
                Requests.BoardGet, Requests.QuestionsList, Requests.ModelsList, Requests.SessionsList, Requests.PermissionsList -> emptyList<Any>() as R
                else -> Unit as R
            }
        }
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)
        try {
            val deps = ChatDeps(
                SessionRepository(fakeHub, scope),
                TranscriptRepository(fakeHub, scope),
                PermissionRepository(fakeHub, scope),
                ModelRepository(fakeHub, scope),
                QuotaRepository(fakeHub, scope),
                BoardRepository(fakeHub, scope),
                EnvironmentRepository(fakeHub),
                QuestionRepository(fakeHub, scope),
            )
            val s1 = session("s1", "ada", SessionState.Running)
            var currentActivity by mutableStateOf<SessionActivity>(SessionActivity.Thinking)

            setContent {
                PotionTheme(dark = true) {
                    val clock = rememberMascotClock()
                    CompositionLocalProvider(
                        LocalActions provides rememberActionRunner(SnackbarHostState()),
                        LocalMascotClock provides clock,
                    ) {
                        Box(Modifier.size(640.dp, 500.dp)) {
                            ChatScreen(s1, ada, deps, connected = true, wide = true, activity = currentActivity)
                        }
                    }
                }
            }
            waitForIdle()

            onNodeWithTag("chat_thinking_row").assertIsDisplayed()
            onNodeWithText("Ada is thinking…").assertIsDisplayed()
            val nodes = onAllNodesWithTag("mascot_activity", useUnmergedTree = true).fetchSemanticsNodes()
            assertTrue(nodes.any { hasStateDescription("thinking").matches(it) })

            currentActivity = SessionActivity.Writing
            waitForIdle()
            assertEquals(0, onAllNodesWithTag("chat_thinking_row").fetchSemanticsNodes().size)
        } finally {
            scope.cancel()
        }
    }
}
