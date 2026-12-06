package dev.potion.desktop

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.size
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.data.EnvironmentRepository
import dev.potion.shared.data.LooseSessionRepository
import dev.potion.shared.protocol.LooseRuntime
import dev.potion.shared.protocol.LooseRuntimeInfo
import dev.potion.shared.protocol.LooseSession
import dev.potion.shared.protocol.NodePairInfo
import dev.potion.shared.protocol.NodeSummary
import dev.potion.ui.components.LocalActions
import dev.potion.ui.components.rememberActionRunner
import dev.potion.ui.sessions.LooseNewScreen
import dev.potion.ui.sessions.LooseReadScreen
import dev.potion.ui.sessions.LooseSessionsScreen
import dev.potion.ui.sessions.LooseSessionsUiState
import dev.potion.ui.sessions.MAIN_MACHINE_KEY
import dev.potion.ui.sessions.machineLabel
import dev.potion.ui.sessions.nodeStatusText
import dev.potion.ui.settings.NodesAccess
import dev.potion.ui.settings.NodesSection
import dev.potion.ui.settings.nodePairCommand
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** Estados 1, 3, 6, 7 y 8 de docs/features/sesiones.md con máquinas (fase 2, decisión 0046). */
@OptIn(ExperimentalTestApi::class)
class NodesScreensTest {
    private val now = System.currentTimeMillis()
    private val laptop = NodeSummary("n-lap", "laptop", online = true, lastSeenAt = now, version = "0.2.0", runtimes = listOf("claude"))
    private val desk = NodeSummary("n-desk", "desk", online = false, lastSeenAt = now - 5 * 60_000, runtimes = listOf("claude", "opencode"))
    private val onMain = LooseSession(LooseRuntime.Claude, "main-1", "Hub work", "/home/ana/code/potion", null, now - 60_000, canFork = true)
    private val onLaptop = LooseSession(LooseRuntime.Claude, "lap-1", "Laptop work", "/home/ana/code/kitto", null, now - 120_000, canFork = true, nodeId = "n-lap")
    private val onDesk = LooseSession(LooseRuntime.Claude, "desk-1", "Desk work", "/home/ana/code/shop", null, now - 180_000, canFork = true, nodeId = "n-desk")
    private val rtMain = LooseRuntimeInfo(LooseRuntime.Claude, "Claude Code", true, listOf("~/.claude/projects"))
    private val rtMainAgy = LooseRuntimeInfo(LooseRuntime.Agy, "Antigravity", false, listOf("~/.gemini"))
    private val rtLaptop = LooseRuntimeInfo(LooseRuntime.Claude, "Claude Code", true, listOf("~/.claude/projects"), nodeId = "n-lap")

    @Test fun nombresYEstadosDeMaquina() {
        assertNull(machineLabel(null, emptyList()))
        assertEquals("This machine", machineLabel(null, listOf(laptop)))
        assertEquals("laptop", machineLabel("n-lap", listOf(laptop)))
        assertEquals("desk · offline", machineLabel("n-desk", listOf(desk)))
        assertEquals("Online", nodeStatusText(laptop, now))
        assertEquals("Offline · seen 5 min ago", nodeStatusText(desk, now))
        val state = LooseSessionsUiState(sessions = listOf(onMain, onLaptop, onDesk), machineFilter = "n-lap")
        assertEquals(listOf("lap-1"), state.visibleSessions.map { it.id })
        assertEquals(listOf("main-1"), state.copy(machineFilter = MAIN_MACHINE_KEY).visibleSessions.map { it.id })
        assertEquals("potion-hub node pair ws://192.168.0.182:7317/ws 123456", nodePairCommand("ws://192.168.0.182:7317/ws", "123456"))
    }

    @Test fun estado1ListaConMaquinasYFiltro() = runComposeUiTest {
        val hub = FakeLooseHub(runtimes = listOf(rtMain, rtLaptop), sessions = listOf(onMain, onLaptop, onDesk))
        setContent {
            PotionTheme(dark = true) {
                CompositionLocalProvider(LocalActions provides rememberActionRunner(remember { SnackbarHostState() })) {
                    Box(Modifier.size(412.dp, 800.dp)) { LooseSessionsScreen(LooseSessionRepository(hub), listOf(laptop, desk), onOpen = {}) }
                }
            }
        }
        waitForIdle()
        assertEquals(2, onAllNodesWithTag("loose_machine", useUnmergedTree = true).fetchSemanticsNodes().size)
        onNodeWithTag("loose_machine_offline", useUnmergedTree = true).assertIsDisplayed()
        assertEquals(2, onAllNodesWithText("desk · offline").fetchSemanticsNodes().size)
        // Claude Code is on two machines but has one filter.
        assert(onAllNodesWithTag("loose_filter_claude").fetchSemanticsNodes().size == 1)
        onNodeWithTag("loose_filter_machine_n-lap").performClick()
        waitForIdle()
        onNodeWithTag("loose_session_row_lap-1").assertIsDisplayed()
        onNodeWithTag("loose_session_row_main-1").assertDoesNotExist()
        onNodeWithTag("loose_session_row_desk-1").assertDoesNotExist()
    }

    @Test fun estado7MaquinaApagadaSoloSeLee() = runComposeUiTest {
        val hub = FakeLooseHub(sessions = listOf(onDesk))
        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(412.dp, 800.dp)) {
                    LooseReadScreen(onDesk, LooseSessionRepository(hub), onContinued = {}, onBack = {}, nodes = listOf(laptop, desk))
                }
            }
        }
        waitForIdle()
        onNodeWithTag("loose_machine_offline", useUnmergedTree = true).assertIsDisplayed()
        onNodeWithTag("loose_offline_note").assertIsDisplayed()
        onNodeWithText("desk is offline. The conversation continues when it reconnects.").assertIsDisplayed()
        onNodeWithTag("loose_continue_fork").assertDoesNotExist()
        assertEquals("n-desk", hub.historyPayloads.single().nodeId)
    }

    @Test fun estado4ContinuarEnUnNodoLlevaSuMaquina() = runComposeUiTest {
        val hub = FakeLooseHub(sessions = listOf(onLaptop))
        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(412.dp, 800.dp)) {
                    LooseReadScreen(onLaptop, LooseSessionRepository(hub), onContinued = {}, onBack = {}, nodes = listOf(laptop))
                }
            }
        }
        waitForIdle()
        onNodeWithTag("loose_continue_fork").performClick()
        waitForIdle()
        assertEquals("n-lap", hub.continuePayloads.single().nodeId)
    }

    @Test fun estado6NuevaSesionEligeMaquina() = runComposeUiTest {
        val hub = FakeLooseHub(runtimes = listOf(rtMain, rtMainAgy, rtLaptop))
        var started: Pair<LooseRuntime, String?>? = null
        setContent {
            PotionTheme(dark = true) {
                CompositionLocalProvider(LocalActions provides rememberActionRunner(remember { SnackbarHostState() })) {
                    Box(Modifier.size(412.dp, 900.dp)) {
                        LooseNewScreen(
                            repo = LooseSessionRepository(hub),
                            recentFolders = listOf("/home/ana/code/potion"),
                            environments = EnvironmentRepository(hub),
                            connected = true,
                            onStart = { rt, _, _, nodeId, _, _ -> started = rt to nodeId },
                            onBack = {},
                            nodes = listOf(laptop, desk),
                            recentFoldersOn = { if (it == null) listOf("/home/ana/code/potion") else listOf("/home/ana/code/kitto") },
                        )
                    }
                }
            }
        }
        waitForIdle()
        onNodeWithTag("loose_pick_machine").assertIsDisplayed()
        onNodeWithTag("loose_pick_runtime_agy").assertIsDisplayed()
        onNodeWithTag("loose_pick_machine_n-lap").performClick()
        waitForIdle()
        // En la laptop solo está Claude Code, y las carpetas son las suyas.
        onNodeWithTag("loose_pick_runtime_agy").assertDoesNotExist()
        onNodeWithText("kitto").assertIsDisplayed()
        onNode(hasSetTextAction()).performTextInput("Run the tests")
        onNodeWithContentDescription("Send").performClick()
        waitForIdle()
        assertEquals(LooseRuntime.Claude to "n-lap", started)
        // Una máquina apagada no deja escribir.
        onNodeWithTag("loose_pick_machine_n-desk").performClick()
        waitForIdle()
        onNodeWithText("No runtimes installed").assertIsDisplayed()
    }

    @Test fun estado8MaquinasEnAjustes() = runComposeUiTest {
        val removed = mutableListOf<String>()
        setContent {
            PotionTheme(dark = true) {
                Column {
                    NodesSection(
                        NodesAccess(listOf(laptop, desk), pair = { NodePairInfo("482913", now + 5 * 60_000) }, remove = { removed += it }),
                        hubUrl = "ws://192.168.0.182:7317/ws",
                        connected = true,
                    )
                }
            }
        }
        onNodeWithTag("nodes_section").assertIsDisplayed()
        onNodeWithTag("node_row_n-lap").assertIsDisplayed()
        onNodeWithText("Online · Claude Code · v0.2.0").assertIsDisplayed()
        onNodeWithText("Offline · seen 5 min ago · Claude Code · opencode").assertIsDisplayed()
        onNodeWithTag("node_pair").performClick()
        waitForIdle()
        onNodeWithTag("node_pair_pin").assertIsDisplayed()
        onNodeWithText("potion-hub node pair ws://192.168.0.182:7317/ws 482913").assertIsDisplayed()
        onNodeWithTag("node_remove_n-desk").performClick()
        waitForIdle()
        assertEquals(listOf("n-desk"), removed)
    }

    @Test fun sinNodosNoSeNombraLaMaquina() = runComposeUiTest {
        val hub = FakeLooseHub(runtimes = listOf(rtMain), sessions = listOf(onMain))
        setContent {
            PotionTheme(dark = true) {
                CompositionLocalProvider(LocalActions provides rememberActionRunner(remember { SnackbarHostState() })) {
                    Box(Modifier.size(412.dp, 800.dp)) { LooseSessionsScreen(LooseSessionRepository(hub), emptyList(), onOpen = {}) }
                }
            }
        }
        waitForIdle()
        onNodeWithTag("loose_session_row_main-1").assertIsDisplayed()
        onNodeWithTag("loose_machine", useUnmergedTree = true).assertDoesNotExist()
        onNodeWithTag("loose_filter_machine_all").assertDoesNotExist()
    }
}
