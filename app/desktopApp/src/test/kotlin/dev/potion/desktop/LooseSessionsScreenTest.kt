package dev.potion.desktop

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
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.client.HubApi
import dev.potion.shared.data.EnvironmentRepository
import dev.potion.shared.data.LooseSessionRepository
import dev.potion.shared.protocol.Empty
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.LooseContinueMode
import dev.potion.shared.protocol.LooseContinuePayload
import dev.potion.shared.protocol.LooseHistory
import dev.potion.shared.protocol.LooseHistoryMessage
import dev.potion.shared.protocol.LooseMessageRole
import dev.potion.shared.protocol.LooseRuntime
import dev.potion.shared.protocol.LooseRuntimeInfo
import dev.potion.shared.protocol.LooseSession
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.Request
import dev.potion.shared.protocol.SessionKind
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.chat.ChatHeader
import dev.potion.ui.components.LocalActions
import dev.potion.ui.components.rememberActionRunner
import dev.potion.ui.environment.Environment
import dev.potion.ui.sessions.LooseNewScreen
import dev.potion.ui.sessions.LooseReadScreen
import dev.potion.ui.sessions.LooseSessionsScreen
import dev.potion.ui.sessions.MobileHome
import dev.potion.ui.sessions.PersonaGroup
import dev.potion.ui.theme.PotionTheme
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlin.test.Test
import kotlin.test.assertEquals

private class FakeLooseHub(
    var runtimes: List<LooseRuntimeInfo> = emptyList(),
    var sessions: List<LooseSession> = emptyList(),
    var history: LooseHistory = LooseHistory(emptyList()),
) : HubApi {
    override val connection = MutableStateFlow<ConnectionState>(ConnectionState.Connected("test"))
    override val messages = MutableSharedFlow<HubMessage>(extraBufferCapacity = 32)
    val calls = mutableListOf<String>()
    val continuePayloads = mutableListOf<LooseContinuePayload>()
    var nextContinueSummary: (LooseContinuePayload) -> SessionSummary = { p ->
        val orig = sessions.firstOrNull { it.id == p.id }
        val baseTitle = orig?.title ?: p.id
        SessionSummary(
            id = "s-cont-${p.id}",
            personaId = p.runtime.personaId,
            projectDir = orig?.projectDir ?: "/code/potion",
            title = if (p.mode == LooseContinueMode.Fork) "Copy of $baseTitle" else baseTitle,
            state = SessionState.Idle,
            createdAt = 1000L,
            updatedAt = 1000L,
            kind = SessionKind.Loose,
            runtime = p.runtime.wire,
        )
    }

    @Suppress("UNCHECKED_CAST")
    override suspend fun <P, R> call(request: Request<P, R>, payload: P): R {
        calls += request.type
        return when (request.type) {
            "loose.runtimes" -> runtimes
            "loose.list" -> sessions
            "loose.history" -> history
            "loose.continue" -> {
                val p = payload as LooseContinuePayload
                continuePayloads += p
                nextContinueSummary(p)
            }
            "runtime.commands" -> emptyList<Any>()
            else -> Empty
        } as R
    }
}

@OptIn(ExperimentalTestApi::class)
class LooseSessionsScreenTest {
    private val now = System.currentTimeMillis()
    private val rtClaude = LooseRuntimeInfo(LooseRuntime.Claude, "Claude Code", true, listOf("/home/ana/.claude/projects"))
    private val rtOpencode = LooseRuntimeInfo(LooseRuntime.Opencode, "opencode", true, listOf("/home/ana/code/shop"))
    private val rtAgy = LooseRuntimeInfo(LooseRuntime.Agy, "Antigravity", false, listOf("/home/ana/.gemini/conversation_summaries.db"))

    private val sampleClaude = LooseSession(LooseRuntime.Claude, "cc-1", "Fix OAuth callback timeout", "/home/ana/code/potion", "main", now - 60_000L, canFork = true)
    private val sampleOpencode = LooseSession(LooseRuntime.Opencode, "oc-2", "Refactor SQLite queries", "/home/ana/code/kitto", null, now - 120_000L, canFork = true)
    private val sampleAgy = LooseSession(LooseRuntime.Agy, "agy-3", "Memory spike on Android", "/home/ana/code/potion", null, now - 180_000L, canFork = false, inUse = true)

    @Test fun estado1ListaFiltraYRecargaSoloRuntimesInstalados() = runComposeUiTest {
        val hub = FakeLooseHub(
            runtimes = listOf(rtClaude, rtOpencode),
            sessions = listOf(sampleClaude, sampleOpencode),
        )
        var opened: LooseSession? = null

        setContent {
            PotionTheme(dark = true) {
                CompositionLocalProvider(LocalActions provides rememberActionRunner(remember { SnackbarHostState() })) {
                Box(Modifier.size(412.dp, 800.dp)) {
                    LooseSessionsScreen(LooseSessionRepository(hub), onOpen = { opened = it }, onBack = {})
                }
                }
            }
        }
        waitForIdle()

        onNodeWithTag("loose_session_row_cc-1").assertIsDisplayed()
        onNodeWithTag("loose_session_row_oc-2").assertIsDisplayed()
        onNodeWithText("Fix OAuth callback timeout").assertIsDisplayed()
        onNodeWithText("potion").assertIsDisplayed()
        onNodeWithTag("loose_filter_claude").assertIsDisplayed()
        onNodeWithTag("loose_filter_opencode").assertIsDisplayed()
        onNodeWithTag("loose_filter_agy").assertDoesNotExist()
        assertEquals(2, onAllNodesWithTag("loose_runtime_badge").fetchSemanticsNodes().size)

        onNodeWithTag("loose_filter_opencode").performClick()
        waitForIdle()
        onNodeWithTag("loose_session_row_oc-2").assertIsDisplayed()
        onNodeWithTag("loose_session_row_cc-1").assertDoesNotExist()

        onNodeWithTag("loose_reload").performClick()
        waitForIdle()
        assertEquals(2, hub.calls.count { it == "loose.list" })

        onNodeWithTag("loose_session_row_oc-2").performClick()
        assertEquals("oc-2", opened?.id)
    }

    @Test fun estado2VaciaMuestraRutasBuscadasPorRuntime() = runComposeUiTest {
        val hub = FakeLooseHub(runtimes = listOf(rtClaude, rtAgy), sessions = emptyList())

        setContent {
            PotionTheme(dark = true) {
                CompositionLocalProvider(LocalActions provides rememberActionRunner(remember { SnackbarHostState() })) {
                Box(Modifier.size(412.dp, 800.dp)) {
                    LooseSessionsScreen(LooseSessionRepository(hub), onOpen = {}, onBack = {})
                }
                }
            }
        }
        waitForIdle()

        onNodeWithTag("empty_state").assertIsDisplayed()
        onNodeWithText("No sessions found on this machine").assertIsDisplayed()
        onNodeWithText("/home/ana/.claude/projects", substring = true).assertIsDisplayed()
        onNodeWithText("/home/ana/.gemini/conversation_summaries.db", substring = true).assertIsDisplayed()
    }

    @Test fun estados3Y4LeerYContinuarEnCopiaAbreCabeceraCopyOf() = runComposeUiTest {
        val hub = FakeLooseHub(
            runtimes = listOf(rtClaude),
            sessions = listOf(sampleClaude),
            history = LooseHistory(
                messages = listOf(
                    LooseHistoryMessage(LooseMessageRole.User, "Why does OAuth time out?", now - 60_000L),
                    LooseHistoryMessage(LooseMessageRole.Assistant, "The timeout is 5s.", now - 50_000L),
                ),
            ),
        )
        var continued by mutableStateOf<SessionSummary?>(null)

        setContent {
            PotionTheme(dark = true) {
                CompositionLocalProvider(LocalActions provides rememberActionRunner(remember { SnackbarHostState() })) {
                Box(Modifier.size(412.dp, 800.dp)) {
                    val created = continued
                    if (created == null) {
                        LooseReadScreen(sampleClaude, LooseSessionRepository(hub), onContinued = { continued = it }, onBack = {})
                    } else {
                        ChatHeader(created, persona = null, siblings = listOf(created), onSelectSession = {}, onNewSession = {}, onBack = {})
                    }
                }
                }
            }
        }
        waitForIdle()

        onNodeWithTag("loose_runtime_badge").assertIsDisplayed()
        onNodeWithText("potion").assertIsDisplayed()
        onNodeWithText("Why does OAuth time out?").assertIsDisplayed()
        onNodeWithText("The timeout is 5s.").assertIsDisplayed()
        onNodeWithTag("loose_continue_fork").assertIsDisplayed()
        onNodeWithText("The original stays as it is; you can keep using it in its app.").assertIsDisplayed()

        onNodeWithTag("loose_continue_fork").performClick()
        waitForIdle()

        assertEquals(LooseContinueMode.Fork, hub.continuePayloads.single().mode)
        onNodeWithTag("loose_forked_from").assertIsDisplayed()
        onNodeWithText("Copy of Fix OAuth callback timeout").assertIsDisplayed()
    }

    @Test fun estado5SinCopiaPosibleMuestraAvisoVistaPreviaYBotones() = runComposeUiTest {
        val hub = FakeLooseHub(
            runtimes = listOf(rtAgy),
            sessions = listOf(sampleAgy),
            history = LooseHistory(
                messages = listOf(LooseHistoryMessage(LooseMessageRole.Assistant, "Summary preview", now - 10_000L)),
                partial = true,
            ),
        )
        var continued by mutableStateOf<SessionSummary?>(null)

        setContent {
            PotionTheme(dark = true) {
                CompositionLocalProvider(LocalActions provides rememberActionRunner(remember { SnackbarHostState() })) {
                Box(Modifier.size(412.dp, 800.dp)) {
                    LooseReadScreen(sampleAgy, LooseSessionRepository(hub), onContinued = { continued = it }, onBack = {})
                }
                }
            }
        }
        waitForIdle()

        onNodeWithTag("loose_partial_notice").assertIsDisplayed()
        onNodeWithTag("loose_in_use_warning").assertIsDisplayed()
        onNodeWithText("Active in another app").assertIsDisplayed()
        onNodeWithText("This session may be open in another app. Writing here and there at once can mix the conversation.").assertIsDisplayed()
        onNodeWithTag("loose_continue_here").assertIsDisplayed()
        onNodeWithTag("loose_just_read").assertIsDisplayed()

        // Just read mantiene solo lectura sin enviar loose.continue.
        onNodeWithTag("loose_just_read").performClick()
        waitForIdle()
        assertEquals(0, hub.continuePayloads.size)
        onNodeWithText("Read-only mode").assertIsDisplayed()

        // Reabrir y continuar en el sitio envía mode = here.
        onNodeWithText("Continue here").performClick()
        waitForIdle()
        onNodeWithTag("loose_continue_here").performClick()
        waitForIdle()
        assertEquals(LooseContinueMode.Here, hub.continuePayloads.single().mode)
        assertEquals("s-cont-agy-3", continued?.id)
    }

    @Test fun estado6NuevaSesionSueltaYPortadaMovilSinPersona() = runComposeUiTest {
        val hub = FakeLooseHub(runtimes = listOf(rtClaude, rtAgy))
        var navOpened = false
        var newLooseClicked by mutableStateOf(false)
        var started: Triple<LooseRuntime, Environment, String>? = null
        val personas = listOf(PersonaSummary("ada", "Ada", "coordinador", "opus"))
        val loosePotionSession = SessionSummary(
            id = "s-loose-1",
            personaId = "loose-claude",
            projectDir = "/home/ana/code/potion",
            title = "Copy of Fix OAuth",
            state = SessionState.Idle,
            preview = "Checking timeout",
            createdAt = now - 5_000L,
            updatedAt = now - 5_000L,
            kind = SessionKind.Loose,
            runtime = "claude",
        )

        setContent {
            PotionTheme(dark = true) {
                CompositionLocalProvider(LocalActions provides rememberActionRunner(remember { SnackbarHostState() })) {
                Box(Modifier.size(412.dp, 800.dp)) {
                    if (!newLooseClicked) {
                        MobileHome(
                            groups = PersonaGroup.build(personas, emptyList()),
                            personas = personas,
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
                            onLooseSessions = { navOpened = true },
                            onNewLooseSession = { newLooseClicked = true },
                            looseSessions = listOf(loosePotionSession),
                        )
                    } else {
                        LooseNewScreen(
                            repo = LooseSessionRepository(hub),
                            recentFolders = listOf("/home/ana/code/potion"),
                            environments = EnvironmentRepository(hub),
                            connected = true,
                            onStart = { rt, env, text -> started = Triple(rt, env, text) },
                            onBack = {},
                        )
                    }
                }
                }
            }
        }
        waitForIdle()

        // Portada móvil: sección Sessions y sesión suelta en la lista normal con insignia del runtime (sin romperse).
        onNodeWithTag("loose_sessions_nav").assertIsDisplayed()
        onNodeWithTag("loose_sessions_nav").performClick()
        assertEquals(true, navOpened)
        onNodeWithText("Copy of Fix OAuth").assertIsDisplayed()
        onNodeWithTag("loose_runtime_badge").assertIsDisplayed()

        // Menú "+" → "New session" (loose_new).
        onNodeWithContentDescription("New").performClick()
        waitForIdle()
        onNodeWithTag("loose_new").assertIsDisplayed()
        onNodeWithTag("loose_new").performClick()
        waitForIdle()

        // Solo runtimes instalados + selector de entorno + primer mensaje.
        onNodeWithTag("loose_pick_runtime_claude").assertIsDisplayed()
        onNodeWithTag("loose_pick_runtime_agy").assertIsDisplayed()
        onNodeWithTag("loose_pick_runtime_opencode").assertDoesNotExist()

        onNodeWithTag("loose_pick_runtime_agy").performClick()
        onNodeWithText("No environment").performClick()
        onNodeWithText("Message Antigravity…").assertIsDisplayed()
        onNode(hasSetTextAction()).performTextInput("Inspect crash logs")
        onNodeWithContentDescription("Send").performClick()
        waitForIdle()

        assertEquals(Triple(LooseRuntime.Agy, Environment.None, "Inspect crash logs"), started)
        assertEquals("loose-agy", started?.first?.personaId)
    }
}
