package dev.potion.desktop

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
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
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.EnvironmentFilter
import dev.potion.shared.data.EnvironmentRepository
import dev.potion.shared.data.LooseSessionRepository
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.LooseRuntime
import dev.potion.shared.protocol.LooseRuntimeInfo
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.board.BoardQuery
import dev.potion.ui.board.BoardScreen
import dev.potion.ui.components.LocalActions
import dev.potion.ui.components.rememberActionRunner
import dev.potion.ui.environment.Environment
import dev.potion.ui.environment.EnvironmentSelection
import dev.potion.ui.environment.environmentOptions
import dev.potion.ui.environment.inEnvironment
import dev.potion.ui.environment.proposedFolders
import dev.potion.ui.sessions.HomeListActions
import dev.potion.ui.sessions.HomeListModel
import dev.potion.ui.sessions.LooseNewScreen
import dev.potion.ui.sessions.MobileHome
import dev.potion.ui.sessions.PersonaGroup
import dev.potion.ui.theme.PotionTheme
import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.ListSerializer
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals

/** Estados 1–5 y 7 de docs/features/selector-environment.md con `protocol/examples/sessions.json` y `board.json`. */
@OptIn(ExperimentalTestApi::class)
class EnvironmentSelectorTest {
    private fun <T> fixture(name: String, s: KSerializer<T>): T =
        ProtocolJson.decodeFromString(s, File("../../protocol/examples/$name").readText())

    private val potion = "/home/user/coding/potion"
    private val kitto = "/home/user/coding/kitto"
    private val personas = fixture("personas.json", ListSerializer(PersonaSummary.serializer()))
    private val sessions = fixture("sessions.json", ListSerializer(SessionSummary.serializer()))
    private val potionCards = fixture("board.json", ListSerializer(Card.serializer()))
    private val kittoCard = Card(
        "card-kitto", kitto, "Carrito: total con descuento", "", status = CardStatus.Ready, assignees = emptyList(),
        evidence = emptyList(), verdicts = emptyList(), comments = emptyList(), createdAt = 1, updatedAt = 2,
    )
    private val cards = potionCards + kittoCard

    /** La portada y el tablero con una sola elección compartida, como en la app. */
    @Composable
    private fun HomeAndBoard(sessions: List<SessionSummary>, initial: EnvironmentFilter = EnvironmentFilter.All, onNewLoose: () -> Unit = {}) {
        var selected by remember { mutableStateOf(initial) }
        val env = EnvironmentSelection(environmentOptions(sessions, cards, selected), selected) { selected = it }
        val groups = PersonaGroup.build(personas, sessions.inEnvironment(selected))
        PotionTheme(dark = true) {
            CompositionLocalProvider(LocalActions provides rememberActionRunner(remember { SnackbarHostState() })) {
                Row(Modifier.size(1700.dp, 1000.dp)) {
                    Box(Modifier.size(412.dp, 1000.dp)) {
                        MobileHome(
                            HomeListModel(groups, personas), HomeListActions(onNewLooseSession = onNewLoose), "", {}, {}, {}, {}, {},
                            environments = env,
                        )
                    }
                    Box(Modifier.size(1280.dp, 1000.dp)) {
                        BoardScreen(cards, personas, BoardQuery(), {}, null, {}, null, {}, {}, { _, _ -> }, null, wide = true, environments = env)
                    }
                }
            }
        }
    }

    private fun ComposeUiTest.selector(): SemanticsNodeInteraction = onAllNodesWithTag("env_selector").onFirst()

    private fun ComposeUiTest.rows(): List<String> =
        sessions.map { it.id }.filter { onAllNodesWithTag("session_row_$it").fetchSemanticsNodes().isNotEmpty() }

    private fun ComposeUiTest.cardShown(title: String) = onAllNodes(hasText(title)).fetchSemanticsNodes().isNotEmpty()

    private fun ComposeUiTest.pick(label: String) {
        selector().performClick()
        waitForIdle()
        onNode(hasText(label) and (hasTestTag("env_option") or hasTestTag("env_option_all") or hasTestTag("env_option_none")), useUnmergedTree = false)
            .performClick()
        waitForIdle()
    }

    @Test fun estados1Y2TodosYMenu() = runComposeUiTest {
        setContent { HomeAndBoard(sessions) }
        waitForIdle()
        // 1: «All environments» y las 5 sesiones.
        assertEquals(2, onAllNodesWithTag("env_selector").fetchSemanticsNodes().size, "en la portada y en el tablero")
        selector().assertTextContains("All environments")
        assertEquals(sessions.map { it.id }.toSet(), rows().toSet())

        // 2: el menú, potion (más reciente) antes que kitto y sin «No environment».
        selector().performClick()
        waitForIdle()
        onNodeWithTag("env_option_all").assertTextContains("All environments")
        val folders = onAllNodesWithTag("env_option").fetchSemanticsNodes().map { n ->
            n.config.getOrElse(androidx.compose.ui.semantics.SemanticsProperties.Text) { emptyList() }.joinToString { it.text }
        }
        assertEquals(listOf("potion", "kitto"), folders)
        onNodeWithTag("env_option_none").assertDoesNotExist()
    }

    @Test fun estado2NoEnvironmentSiHayChatsSinCarpeta() = runComposeUiTest {
        val chat = SessionSummary("s-chat", "ada", "/home/user/.potion/chats", "Ada · idea", SessionState.Idle, createdAt = 1, updatedAt = 1, environment = null)
        setContent { HomeAndBoard(sessions + chat) }
        selector().performClick()
        waitForIdle()
        onNodeWithTag("env_option_none").assertTextContains("No environment")
    }

    @Test fun estados3Y4UnoElegidoFiltraPortadaYTablero() = runComposeUiTest {
        setContent { HomeAndBoard(sessions) }
        waitForIdle()
        // 3: potion → sus 4 sesiones (también la del worktree) y sus 7 tarjetas; ni la sesión ni la tarjeta de kitto.
        pick("potion")
        onAllNodesWithTag("env_selector").fetchSemanticsNodes().forEachIndexed { i, _ -> onAllNodesWithTag("env_selector")[i].assertTextContains("potion") }
        assertEquals(setOf("s-ada-1", "s-kai-1", "s-vera-1", "s-kai-3"), rows().toSet())
        onNodeWithText("bug del carrito").assertDoesNotExist()
        potionCards.forEach { assertEquals(true, cardShown(it.title), it.title) }
        assertEquals(false, cardShown("Carrito: total con descuento"))

        // 4: kitto → solo «Kai · bug del carrito» y su tarjeta. Cambiarlo en el tablero cambia la portada.
        onAllNodesWithTag("env_selector")[1].performClick()
        waitForIdle()
        onNode(hasText("kitto") and hasTestTag("env_option")).performClick()
        waitForIdle()
        selector().assertTextContains("kitto")
        assertEquals(listOf("s-kai-2"), rows())
        onNodeWithText("bug del carrito").assertExists()
        assertEquals(true, cardShown("Carrito: total con descuento"))
        potionCards.forEach { assertEquals(false, cardShown(it.title), it.title) }
    }

    @Test fun estado5ElegidoSinSesiones() = runComposeUiTest {
        setContent { HomeAndBoard(sessions.filter { it.environmentKey == kitto }, initial = EnvironmentFilter.Folder(potion)) }
        waitForIdle()
        selector().assertTextContains("potion")
        onNodeWithTag("env_empty").assertTextContains("No sessions in potion")
        assertEquals(emptyList(), rows())
    }

    @Test fun estado7NuevaSesionProponeLaCarpetaDelEnvironment() = runComposeUiTest {
        val hub = FakeLooseHub(runtimes = listOf(LooseRuntimeInfo(LooseRuntime.Claude, "Claude Code", true, listOf("/home/user/.claude/projects"))))
        var newLoose by mutableStateOf(false)
        var started: Environment? = null
        val recent = listOf(kitto, potion) // lo más reciente es kitto: sin el environment elegido, propondría kitto
        setContent {
            if (!newLoose) HomeAndBoard(sessions, initial = EnvironmentFilter.Folder(potion), onNewLoose = { newLoose = true })
            else PotionTheme(dark = true) {
                CompositionLocalProvider(LocalActions provides rememberActionRunner(remember { SnackbarHostState() })) {
                    Box(Modifier.size(412.dp, 800.dp)) {
                        LooseNewScreen(
                            LooseSessionRepository(hub), proposedFolders(EnvironmentFilter.Folder(potion), recent), EnvironmentRepository(hub), connected = true,
                            onStart = { _, env, _, _, _, _ -> started = env }, onBack = {},
                        )
                    }
                }
            }
        }
        waitForIdle()
        onAllNodesWithTag("env_selector").onFirst().assertTextContains("potion")
        onNodeWithContentDescription("New").performClick()
        waitForIdle()
        onNodeWithTag("loose_new").performClick()
        waitForIdle()
        waitUntil(timeoutMillis = 3_000) { onAllNodes(hasSetTextAction()).fetchSemanticsNodes().isNotEmpty() }
        onNode(hasSetTextAction()).performTextInput("Hola")
        onNodeWithContentDescription("Send").performClick()
        waitForIdle()
        assertEquals(Environment.Folder(potion), started)
    }
}
