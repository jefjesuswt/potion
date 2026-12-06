package dev.potion.desktop

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.size
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.client.HubApi
import dev.potion.shared.data.BoardRepository
import dev.potion.shared.data.CrewRepository
import dev.potion.shared.data.EnvironmentRepository
import dev.potion.shared.data.ModelRepository
import dev.potion.shared.data.PermissionRepository
import dev.potion.shared.data.QuestionRepository
import dev.potion.shared.data.QuotaRepository
import dev.potion.shared.data.SessionRepository
import dev.potion.shared.data.TranscriptRepository
import dev.potion.shared.protocol.CrewAgentStatus
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.shared.protocol.Request
import dev.potion.shared.protocol.Requests
import dev.potion.shared.protocol.SessionCrew
import dev.potion.shared.protocol.SessionEventEnvelope
import dev.potion.shared.protocol.SessionIdPayload
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.chat.ChatDeps
import dev.potion.ui.chat.ChatScreen
import dev.potion.ui.components.LocalActions
import dev.potion.ui.components.rememberActionRunner
import dev.potion.ui.crew.CrewBandHost
import dev.potion.ui.crew.CrewDetail
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.theme.PotionTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals

/** Estados 1–9 de docs/features/plan-y-subagentes.md con `protocol/examples/session-crew.json`. */
@OptIn(ExperimentalTestApi::class)
class CrewScreensTest {
    private val example: SessionCrew = ProtocolJson.decodeFromString(
        SessionCrew.serializer(),
        File(System.getProperty("user.dir")).resolve("../../protocol/examples/session-crew.json").readText(),
    )

    private fun ComposeUiTest.show(crew: SessionCrew?) = setContent {
        PotionTheme(dark = true) {
            Box(Modifier.size(412.dp, 900.dp)) { Column { CrewBandHost(crew, PersonaLooks.of(null)) } }
        }
    }

    private fun ComposeUiTest.detail(crew: SessionCrew?) = setContent {
        PotionTheme(dark = true) { Box(Modifier.size(412.dp, 1200.dp)) { CrewDetail(crew) } }
    }

    private fun inRow(id: String) = hasAnyAncestor(hasTestTag("crew_agent_$id"))

    private fun ComposeUiTest.assertMascot(id: String, state: String) {
        onNode(hasTestTag("mascot_activity") and inRow(id), useUnmergedTree = true).assert(hasStateDescription(state))
    }

    private fun ComposeUiTest.assertProgress(tag: String, value: Float) {
        onNodeWithTag(tag).assert(SemanticsMatcher.expectValue(SemanticsProperties.ProgressBarRangeInfo, androidx.compose.ui.semantics.ProgressBarRangeInfo(value, 0f..1f)))
    }

    @Test fun estado1SinNada() = runComposeUiTest {
        show(SessionCrew("s1", null, emptyList()))
        onNodeWithTag("crew_band").assertDoesNotExist()
        detail(null)
        onNodeWithTag("crew_plan_empty").assertTextEquals("No plan reported")
        onNodeWithTag("crew_agents_empty").assertTextEquals("No subagents yet")
    }

    @Test fun estados2Y3BarraConPlanYSubagentes() = runComposeUiTest {
        show(example)
        onNodeWithTag("crew_band").assertIsDisplayed()
        onNodeWithTag("crew_band_title").assertTextEquals("Dark mode")
        onNodeWithTag("crew_band_phase").assertTextEquals("Delegate")
        onNodeWithTag("crew_band_count").assertTextEquals("2/5 tasks")
        assertProgress("crew_band_progress", 0.4f)
        onNodeWithTag("crew_band_agents").assertTextEquals("3 agents")
    }

    @Test fun estado3SinPlanSoloSubagentes() = runComposeUiTest {
        show(example.copy(plan = null, agents = example.agents.take(1)))
        onNodeWithTag("crew_band_title").assertTextEquals("Subagents")
        onNodeWithTag("crew_band_agents").assertTextEquals("1 agent")
        onNodeWithTag("crew_band_phase").assertDoesNotExist()
        onNodeWithTag("crew_band_progress").assertDoesNotExist()
    }

    @Test fun estado4ElBotonAbreElDetalleDelPlan() = runComposeUiTest {
        show(example)
        onNodeWithTag("crew_sheet").assertDoesNotExist()
        onNodeWithTag("crew_band_agents").performClick()
        waitForIdle()
        onNodeWithTag("crew_sheet").assertIsDisplayed()
        onNodeWithText("Progress").assertExists()
        onNodeWithTag("crew_plan").assertExists()
        onNodeWithTag("crew_plan_phase").assertTextEquals("Delegate")
        onNodeWithTag("crew_plan_count").assertTextEquals("2/5 tasks")
        (1..5).forEach { onNodeWithTag("crew_task_$it").assertExists() }
        onNodeWithTag("crew_task_6").assertDoesNotExist()
        onNode(hasTestTag("crew_task_1") and hasAnyDescendantText("Map the screens"), useUnmergedTree = true).assertExists()
    }

    @Test fun estado4ConPlanSinSubagentesLaBarraAbreElDetalle() = runComposeUiTest {
        show(example.copy(agents = emptyList()))
        onNodeWithTag("crew_band_agents").assertDoesNotExist()
        onNodeWithTag("crew_band").performClick()
        waitForIdle()
        onNodeWithTag("crew_plan").assertExists()
        onNodeWithTag("crew_agents_empty").assertTextEquals("No subagents yet")
    }

    @Test fun estados5a7FilasDeSubagentes() = runComposeUiTest {
        detail(example)
        onNodeWithTag("crew_agents").assertExists()
        // 5: con pasos.
        onNode(hasText("2/5 · Light/dark toggle") and inRow("t1")).assertExists()
        onNode(hasText("general-purpose") and inRow("t1")).assertExists()
        onNode(hasText("Write theme tests") and inRow("t1")).assertExists()
        onNode(hasText("Sonnet 5.5 · 34 % context") and inRow("t1")).assertExists()
        assertMascot("t1", "working:running")
        // 6: sin pasos ni contexto todavía.
        onNode(hasText("Starting…") and inRow("t2")).assertExists()
        onNode(hasText("code-reviewer") and inRow("t2")).assertExists()
        // 7: terminado.
        onNode(hasText("Done · 1 min 35 s · 41.2k tokens") and inRow("t3")).assertExists()
        assertMascot("t3", "done")
    }

    @Test fun estados6y7RunningFailedYStopped() = runComposeUiTest {
        val (t3, t1, t2) = example.agents
        detail(
            example.copy(
                agents = listOf(
                    t2.copy(contextTokens = 12_000),
                    t1.copy(id = "f", status = CrewAgentStatus.Failed),
                    t3.copy(id = "s", status = CrewAgentStatus.Stopped),
                ),
            ),
        )
        onNode(hasText("Running") and inRow("t2")).assertExists()
        onNode(hasText("6 % context") and inRow("t2")).assertExists()
        onNode(hasText("Failed") and inRow("f")).assertExists()
        assertMascot("f", "error")
        onNode(hasText("Stopped") and inRow("s")).assertExists()
        assertMascot("s", "error")
    }

    @Test fun estado8PlanTerminado() = runComposeUiTest {
        show(example.copy(plan = example.plan!!.copy(finished = true, done = 5)))
        onNodeWithTag("crew_band_phase").assertTextEquals("Done")
        assertProgress("crew_band_progress", 1f)
    }

    /** 9: el chat pide el plan al abrir la sesión y la barra cambia con el aviso, sin recargar. */
    @Test fun estado9EnVivoDesdeElChat() = runComposeUiTest {
        val messages = MutableSharedFlow<HubMessage>(extraBufferCapacity = 16)
        val asked = mutableListOf<SessionIdPayload>()
        val hub = object : HubApi {
            override val connection = MutableStateFlow<ConnectionState>(ConnectionState.Connected("0.28.0", "0.1.0"))
            override val messages = messages
            @Suppress("UNCHECKED_CAST")
            override suspend fun <P, R> call(request: Request<P, R>, payload: P): R = when (request) {
                Requests.SessionCrew -> example.also { asked += payload as SessionIdPayload } as R
                Requests.SessionHistory -> emptyList<SessionEventEnvelope>() as R
                Requests.BoardGet, Requests.QuestionsList, Requests.ModelsList, Requests.SessionsList, Requests.PermissionsList -> emptyList<Any>() as R
                else -> Unit as R
            }
        }
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)
        try {
            val deps = ChatDeps(
                SessionRepository(hub, scope), TranscriptRepository(hub, scope), PermissionRepository(hub, scope),
                ModelRepository(hub, scope), QuotaRepository(hub, scope), BoardRepository(hub, scope),
                EnvironmentRepository(hub), QuestionRepository(hub, scope), crew = CrewRepository(hub, scope),
                attachments = dev.potion.desktop.testAttachments(),
            )
            val kai = PersonaSummary("kai", "Kai", "worker", "sonnet")
            val session = SessionSummary(
                id = example.sessionId, personaId = "kai", projectDir = "/p", title = "Dark mode", state = SessionState.Running,
                createdAt = 1L, updatedAt = 1L,
            )
            setContent {
                PotionTheme(dark = true) {
                    CompositionLocalProvider(LocalActions provides rememberActionRunner(SnackbarHostState())) {
                        Box(Modifier.size(640.dp, 700.dp)) { ChatScreen(session, kai, deps, connected = true) }
                    }
                }
            }
            waitForIdle()
            assertEquals(listOf(SessionIdPayload(example.sessionId)), asked)
            onNodeWithTag("crew_band_count").assertTextEquals("2/5 tasks")

            runBlocking { messages.emit(HubMessage.SessionCrew(example.copy(plan = example.plan!!.copy(done = 5, finished = true)))) }
            waitForIdle()
            onNodeWithTag("crew_band_phase").assertTextEquals("Done")
            onNodeWithTag("crew_band_count").assertTextEquals("5/5 tasks")
            // El aviso de otra sesión no la toca.
            runBlocking { messages.emit(HubMessage.SessionCrew(SessionCrew("otra", null, emptyList()))) }
            waitForIdle()
            onNodeWithTag("crew_band").assertIsDisplayed()
        } finally {
            scope.cancel()
        }
    }
}

private fun hasAnyDescendantText(text: String) = androidx.compose.ui.test.hasAnyDescendant(hasText(text))
