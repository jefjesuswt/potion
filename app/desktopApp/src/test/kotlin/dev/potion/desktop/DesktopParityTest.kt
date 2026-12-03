package dev.potion.desktop

import dev.potion.ui.sessions.HomeListModel
import dev.potion.ui.sessions.HomeListActions
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.width
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.onNodeWithTag
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.flow.MutableStateFlow
import dev.potion.shared.protocol.Request
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.DebateGoal
import dev.potion.shared.data.EnvironmentRepository
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.DebateStatus
import dev.potion.shared.protocol.DebateTurn
import dev.potion.shared.protocol.ModelOption
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.app.NavBadges
import dev.potion.ui.app.NavItem
import dev.potion.ui.app.SidebarHeader
import dev.potion.ui.app.SidebarNav
import dev.potion.ui.components.LocalActions
import dev.potion.ui.components.rememberActionRunner
import dev.potion.ui.debate.DebateScreen
import dev.potion.ui.debate.NewDebateContent
import dev.potion.ui.debate.filterDebates
import dev.potion.ui.persona.PersonaEditorContent
import dev.potion.ui.sessions.PersonaGroup
import dev.potion.ui.sessions.SessionList
import dev.potion.ui.sessions.filterGroups
import dev.potion.ui.settings.HubInfo
import dev.potion.ui.settings.KnowledgeAccess
import dev.potion.ui.settings.PermissionsScreen
import dev.potion.ui.settings.SettingsPane
import dev.potion.ui.settings.SettingsSection
import dev.potion.ui.settings.SettingsSectionContent
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionTheme
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals

/** Paridad de escritorio con móvil: debates en el sidebar, menú "+", editar personas desde el sidebar y Ajustes. */
@OptIn(ExperimentalTestApi::class)
class DesktopParityTest {
    // El selector de carpetas no llama al hub mientras no se pulse Explorar o Clonar.
    private val noHub = object : HubApi {
        override val connection = MutableStateFlow<ConnectionState>(ConnectionState.NotPaired)
        override val messages = emptyFlow<HubMessage>()
        override suspend fun <P, R> call(request: Request<P, R>, payload: P): R = error("sin hub")
    }

    private val dir = File(System.getProperty("potion.e2e.evidence") ?: "build/desktop-parity").apply { mkdirs() }
    private val now = System.currentTimeMillis()
    private val personas = listOf(
        PersonaSummary("ada", "Ada", "coordinador", "opus", "violet", "flask"),
        PersonaSummary("kai", "Kai", "worker", "sonnet", "teal", "cloud"),
        PersonaSummary("rex", "Rex", "revisor", "opencode-go/glm-5.3", "ember", "hexagon", runtime = "opencode"),
    )
    private val sessions = listOf(
        SessionSummary("s1", "kai", "/code/potion", "Kai · Sidebar desktop", SessionState.Idle, createdAt = now - 60_000, updatedAt = now - 30_000),
    )
    private val models = listOf(
        ModelOption("opus", "Opus 5.5"),
        ModelOption("sonnet", "Sonnet 5.5"),
        ModelOption("opencode-go/glm-5.3", "glm-5.3", runtime = "opencode"),
    )

    @Test fun debatesMenuMasYEdicionEnEscritorio() = runComposeUiTest {
        val sampleDebate = Debate(
            id = "d1",
            topic = "SQLite vs Postgres for debates",
            personaIds = listOf("kai", "rex"),
            maxTurns = 10,
            sessionIds = mapOf("kai" to "s-kai", "rex" to "s-rex"),
            turns = listOf(
                DebateTurn("kai", 0, "SQLite keeps the hub zero-config and local-first.", passed = false, at = now - 20_000),
                DebateTurn("rex", 0, "Agreed for single-user hubs, as long as we use WAL.", passed = false, at = now - 10_000),
            ),
            round = 1,
            speaking = "rex",
            status = DebateStatus.Running,
            createdAt = now - 30_000,
            updatedAt = now - 10_000,
        )
        var startedTopic: String? = null
        var startedOrder: List<String>? = null
        var startedGoal: DebateGoal? = null
        var editedPersonaId: String? = null
        var newPersonaClicked = false

        setContent {
            PotionTheme(dark = true) {
                Surface(Modifier.fillMaxSize(), color = Potion.colors.bg) {
                    CompositionLocalProvider(
                        LocalDensity provides Density(1.2f, 1f),
                        LocalActions provides rememberActionRunner(remember { SnackbarHostState() }),
                    ) {
                    var search by remember { mutableStateOf("") }
                    var selectedDebate by remember { mutableStateOf<String?>(null) }
                    var selectedNav by remember { mutableStateOf<NavItem?>(null) }
                    var showNewDebate by remember { mutableStateOf(false) }
                    var showNewPersona by remember { mutableStateOf(false) }
                    val groups = filterGroups(PersonaGroup.build(personas, sessions), search)
                    val visibleDebates = filterDebates(listOf(sampleDebate), personas, search)
                    Row(Modifier.fillMaxSize().background(Potion.colors.bg)) {
                        Column(Modifier.width(300.dp).fillMaxHeight()) {
                            SidebarHeader(
                                search, { search = it },
                                canDebate = personas.size >= 2,
                                onNewPersona = { newPersonaClicked = true; showNewPersona = true },
                                onNewDebate = { showNewDebate = true },
                            )
                            SessionList(
                                HomeListModel(groups, personas, debates = visibleDebates),
                                HomeListActions(
                                    onOpenDebate = { selectedDebate = it.id; selectedNav = null },
                                    onEditPersona = { editedPersonaId = it.id },
                                ),
                                expanded = setOf("kai"),
                                selectedSessionId = null, draftPersonaId = null,
                                onPersonaTap = {},
                                modifier = Modifier.weight(1f),
                                selectedDebateId = selectedDebate,
                            )
                            SidebarNav(selectedNav, NavBadges(toConfirm = 2, permissions = 1)) {
                                selectedNav = it
                                selectedDebate = null
                            }
                        }
                        VerticalDivider(color = Potion.colors.border)
                        Box(Modifier.weight(1f).fillMaxHeight()) {
                            when (selectedNav) {
                                null -> if (selectedDebate == sampleDebate.id) DebateScreen(sampleDebate, personas, onSteer = {}, onClose = {}, onBack = null)
                                NavItem.Permissions -> PermissionsScreen(emptyList(), personas, sessions, { _, _, _ -> }, {}, null)
                                NavItem.Evals, NavItem.Skills, NavItem.Settings -> {
                                    val start = when (selectedNav) {
                                        NavItem.Evals -> SettingsSection.Evals
                                        NavItem.Skills -> SettingsSection.Skills
                                        else -> SettingsSection.General
                                    }
                                    SettingsPane(start) { section ->
                                        SettingsSectionContent(
                                            section, personas, models, HubInfo("ws://127.0.0.1:7317/ws", ConnectionState.Connected("0.11.0")),
                                            KnowledgeAccess({ "" }, {}),
                                            onEditPersona = { editedPersonaId = it.id },
                                            onNewPersona = { newPersonaClicked = true; showNewPersona = true },
                                        )
                                    }
                                }
                                    NavItem.Board, NavItem.Sessions, NavItem.Routines, NavItem.Artifacts -> Unit
                                }
                            }
                            if (showNewDebate || showNewPersona) {
                                VerticalDivider(color = Potion.colors.border)
                                Box(Modifier.width(400.dp).fillMaxHeight().background(Potion.colors.surface)) {
                                    if (showNewDebate) {
                                        NewDebateContent(personas, emptyList(), EnvironmentRepository(noHub), onStart = { p ->
                                            startedTopic = p.topic
                                            startedOrder = p.personaIds
                                            startedGoal = p.goal
                                            showNewDebate = false
                                        }, onDismiss = { showNewDebate = false }, Modifier.fillMaxHeight())
                                    } else if (showNewPersona) {
                                        PersonaEditorContent(
                                            load = null, models = models,
                                            onSave = { _, _ -> showNewPersona = false },
                                            onDismiss = { showNewPersona = false },
                                            modifier = Modifier.fillMaxHeight(),
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // 1. El debate aparece en el sidebar y al abrirlo se ve en el área principal.
        onNodeWithText("Debates · 1").assertIsDisplayed()
        onNodeWithText("1 waiting").assertIsDisplayed()
        onNodeWithText("SQLite vs Postgres for debates").performClick()
        onNodeWithText("Round 2").assertIsDisplayed()
        onNodeWithText("Rex is thinking…").assertIsDisplayed()
        shot(dir, "d1-sidebar-y-debate")

        // 2. El botón "+" despliega New persona y New debate; crear un debate abre en el panel lateral derecho.
        onNodeWithContentDescription("New").performClick()
        onNodeWithText("New persona").assertIsDisplayed()
        onNodeWithText("New debate").assertIsDisplayed()
        shotPopup(dir, "d2-menu-mas")
        onNodeWithText("New debate").performClick()
        // Con objetivo (0047): elegir entre dos opciones. «Start» no se puede pulsar hasta que esté completo.
        onNodeWithTag("debate_start").assertIsNotEnabled()
        onNodeWithTag("debate_goal_question").performTextInput("REST vs WS")
        onNodeWithTag("debate_option_0").performTextInput("REST")
        onNodeWithTag("debate_option_1").performTextInput("WebSocket")
        onAllNodes(hasText("Rex") and hasClickAction()).onLast().performScrollTo().performClick()
        onAllNodes(hasText("Kai") and hasClickAction()).onLast().performScrollTo().performClick()
        shot(dir, "d3-nuevo-debate-panel")
        onNodeWithText("Start debate").performClick()
        assertEquals("REST vs WS", startedTopic)
        assertEquals(listOf("rex", "kai"), startedOrder)
        assertEquals(DebateGoal.Choose("REST vs WS", listOf("REST", "WebSocket")), startedGoal)

        // 3. Editar una persona existente desde la fila del sidebar.
        onNodeWithContentDescription("Edit Kai").performClick()
        assertEquals("kai", editedPersonaId)

        // 4. Permissions, Evals, Skills & MCP y Settings abren directo en el panel principal con buen padding.
        onNodeWithText("Permissions").performClick()
        onNodeWithText("No agent is waiting for you").assertIsDisplayed()
        shot(dir, "d4-permisos")

        onNodeWithText("Evals").performClick()
        onNodeWithText("BLIND SOUL EVALS").assertIsDisplayed()

        onNodeWithText("Permissions").performClick()
        onNodeWithText("Skills & MCP").performClick()
        onNodeWithText("MCP SERVERS").assertIsDisplayed()

        editedPersonaId = null
        onNodeWithText("Permissions").performClick()
        onNodeWithText("Settings").performClick()
        onNodeWithText("Personas").performClick()
        onNodeWithText("Edit Ada").assertIsDisplayed()
        onNodeWithText("New persona").assertIsDisplayed()
        shot(dir, "d5-ajustes-personas")
        onNodeWithText("Edit Ada").performClick()
        assertEquals("ada", editedPersonaId)

        // 5. New persona abre como panel lateral derecho en escritorio (sin hoja arrastrable de móvil).
        onNodeWithText("New persona").performClick()
        onNodeWithText("Shape").assertIsDisplayed()
        shot(dir, "d6-nueva-persona-panel")
    }
}
