package dev.potion.desktop

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.ThemeMode
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.client.HubError
import dev.potion.shared.protocol.MEMORY_MAX
import dev.potion.shared.protocol.MemoryProposal
import dev.potion.shared.protocol.MemoryProposalDecision
import dev.potion.shared.protocol.MemoryProposalStatus
import dev.potion.shared.protocol.PersonaProfile
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.USER_MAX
import dev.potion.ui.settings.HubInfo
import dev.potion.ui.settings.KnowledgeAccess
import dev.potion.ui.settings.SettingsPane
import dev.potion.ui.settings.SettingsSection
import dev.potion.ui.settings.SettingsSectionContent
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionColors
import dev.potion.ui.theme.PotionTheme
import kotlinx.coroutines.flow.MutableStateFlow
import java.io.File
import kotlin.io.path.createTempDirectory
import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * Contratos de `docs/features/conocimiento.md` (los 5 estados y compactación) y selector de tema
 * (`Ajustes → General → Tema`).
 */
@OptIn(ExperimentalTestApi::class)
class KnowledgeAndThemeTest {
    private val personas = listOf(
        PersonaSummary("ada", "Ada", "coordinador", "opus", memoryChars = 200),
        PersonaSummary("kai", "Kai", "worker", "sonnet", memoryChars = 1950),
    )

    private fun profile(id: String, name: String, memory: String) =
        PersonaProfile(id = id, name = name, role = "worker", model = "sonnet", memory = memory)

    @Test fun knowledgeCumpleEstados1A4YEditaMemoria() = runComposeUiTest {
        val profiles = mutableMapOf(
            "ada" to profile("ada", "Ada", "- coordinate cleanly"),
            "kai" to profile("kai", "Kai", "- run gradle tests"),
        )
        val savedProfiles = mutableListOf<PersonaProfile>()
        var reflectCalls = 0
        val access = KnowledgeAccess(
            loadUser = { "I prefer concise replies." },
            saveUser = {},
            loadPersona = { id -> profiles.getValue(id) },
            savePersona = { p -> savedProfiles += p; profiles[p.id] = p },
            proposals = MutableStateFlow(emptyList()),
            reflect = { reflectCalls++; emptyList() },
        )

        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(960.dp, 900.dp)) {
                    SettingsPane(SettingsSection.Knowledge) { section ->
                        SettingsSectionContent(
                            section, personas, emptyList(),
                            HubInfo("ws://127.0.0.1:7317/ws", ConnectionState.Connected("1.0")),
                            access,
                        )
                    }
                }
            }
        }
        waitForIdle()

        // Estado 1: Knowledge en la navegación (sin You), con las tres partes.
        onNodeWithTag("settings_nav_Knowledge").assertIsDisplayed()
        assertEquals(0, onAllNodesWithTag("settings_nav_You").fetchSemanticsNodes().size)
        onNodeWithTag("knowledge_user_count").assertTextEquals("25/$USER_MAX")
        onNodeWithTag("knowledge_persona_ada").assertIsDisplayed()
        onNodeWithTag("knowledge_persona_kai").assertIsDisplayed()

        // Estado 2: Kai supera el 85 % (1950/2200) → barra en tono de aviso.
        onNodeWithTag("knowledge_usage_kai", useUnmergedTree = true).assertTextEquals("1950/$MEMORY_MAX")
        assertEquals(1, onAllNodesWithTag("knowledge_usage_bar_kai", useUnmergedTree = true).fetchSemanticsNodes().count {
            hasStateDescription("warn").matches(it)
        })

        // Estado 4: sin propuestas → "No learnings to review" y botón "Look for learnings".
        onNodeWithTag("memory_proposals_empty").performScrollTo().assertIsDisplayed()
        onNodeWithText("No learnings to review").assertIsDisplayed()
        onNodeWithTag("memory_reflect_run").performScrollTo().performClick()
        waitForIdle()
        assertEquals(1, reflectCalls)

        // Estado 3: tocar Kai despliega su MEMORY.md y guarda con persona.save cambiando solo memory.
        onNodeWithTag("knowledge_persona_kai").performScrollTo().performClick()
        waitForIdle()
        onNodeWithTag("knowledge_save_kai").performScrollTo().assertIsDisplayed()
        onNodeWithTag("knowledge_memory_input_kai").performScrollTo().performTextClearance()
        onNodeWithTag("knowledge_memory_input_kai").performTextInput("- keep tests green")
        onNodeWithTag("knowledge_save_kai").performScrollTo().performClick()
        waitForIdle()
        assertEquals(1, savedProfiles.size)
        assertEquals("- keep tests green", savedProfiles.single().memory)
        assertEquals("kai", savedProfiles.single().id)

        // Superar MEMORY_MAX muestra error y no envía persona.save.
        onNodeWithTag("knowledge_memory_input_kai").performScrollTo().performTextClearance()
        onNodeWithTag("knowledge_memory_input_kai").performTextInput("x".repeat(MEMORY_MAX + 5))
        onNodeWithTag("knowledge_save_kai").performScrollTo().performClick()
        waitForIdle()
        onNodeWithTag("knowledge_memory_error").performScrollTo().assertIsDisplayed()
        assertEquals(1, savedProfiles.size)
    }

    @Test fun propuestaConCompactacionYErrorMemoriaLlenaDespliegaPersona() = runComposeUiTest {
        val proposals = MutableStateFlow(
            listOf(
                MemoryProposal(
                    id = "mp-1",
                    personaId = "kai",
                    sessionId = "s1",
                    line = "- Run gradle and bun tests before finishing",
                    reason = "Merges two redundant rules",
                    status = MemoryProposalStatus.Pending,
                    createdAt = 1L,
                    replaces = listOf("- Run gradle tests", "- Run bun tests"),
                ),
            ),
        )
        var failFull = true
        val access = KnowledgeAccess(
            loadUser = { "" },
            saveUser = {},
            loadPersona = { id -> profile(id, "Kai", "x".repeat(MEMORY_MAX)) },
            savePersona = {},
            proposals = proposals,
            resolveProposal = { id, decision ->
                if (decision == MemoryProposalDecision.Approve && failFull) {
                    throw HubError("memory_full", "MEMORY.md is full (max $MEMORY_MAX chars).")
                }
                val updated = proposals.value.first { it.id == id }.copy(
                    status = if (decision == MemoryProposalDecision.Approve) MemoryProposalStatus.Approved else MemoryProposalStatus.Rejected,
                )
                proposals.value = listOf(updated)
                updated
            },
        )

        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(960.dp, 960.dp)) {
                    SettingsPane(SettingsSection.Knowledge) { section ->
                        SettingsSectionContent(
                            section, personas, emptyList(),
                            HubInfo("ws://127.0.0.1:7317/ws", ConnectionState.Connected("1.0")),
                            access,
                        )
                    }
                }
            }
        }
        waitForIdle()

        // Muestra línea, aviso de compactación "Replaces 2 lines" y acciones Approve / Reject.
        onNodeWithTag("memory_proposals_list").performScrollTo().assertIsDisplayed()
        onNodeWithTag("memory_proposal_mp-1").assertIsDisplayed()
        onNodeWithTag("memory_proposal_replaces_mp-1").assertTextEquals("Replaces 2 lines")
        onNodeWithTag("memory_approve_mp-1").assertIsDisplayed()
        onNodeWithTag("memory_reject_mp-1").assertIsDisplayed()

        // Estado 5: aprobar con memoria llena muestra el aviso y despliega a Kai arriba.
        onNodeWithTag("memory_approve_mp-1").performScrollTo().performClick()
        waitForIdle()
        onNodeWithTag("memory_proposals_error").performScrollTo().assertIsDisplayed()
        onNodeWithText("MEMORY.md of Kai is full: trim it above first").assertIsDisplayed()
        onNodeWithTag("knowledge_save_kai").performScrollTo().assertIsDisplayed()

        // Rechazar saca la propuesta de pendientes.
        failFull = false
        onNodeWithTag("memory_reject_mp-1").performScrollTo().performClick()
        waitForIdle()
        onNodeWithTag("memory_proposals_empty").performScrollTo().assertIsDisplayed()
    }

    @Test fun selectorDeTemaCambiaLaPaletaYSeGuarda() = runComposeUiTest {
        val dir = createTempDirectory("potion-theme-test").toFile()
        try {
            val file = File(dir, "theme")
            val store = FileThemeStore(file)
            assertEquals(ThemeMode.System, store.load())

            var observedDark: Boolean? = null
            setContent {
                var mode by remember { mutableStateOf(store.load()) }
                PotionTheme(mode) {
                    observedDark = Potion.colors == PotionColors.Dark
                    Box(Modifier.size(960.dp, 640.dp)) {
                        SettingsPane(SettingsSection.General) { section ->
                            SettingsSectionContent(
                                section, personas, emptyList(),
                                HubInfo("ws://127.0.0.1:7317/ws", ConnectionState.Connected("1.0")),
                                KnowledgeAccess({ "" }, {}),
                                theme = mode,
                                onSetTheme = { store.save(it); mode = it },
                            )
                        }
                    }
                }
            }
            waitForIdle()

            onNodeWithTag("theme_choice_light").performClick()
            waitForIdle()
            assertEquals(false, observedDark)
            assertEquals(ThemeMode.Light, FileThemeStore(file).load())

            onNodeWithTag("theme_choice_dark").performClick()
            waitForIdle()
            assertEquals(true, observedDark)
            assertEquals(ThemeMode.Dark, FileThemeStore(file).load())

            onNodeWithTag("theme_choice_system").performClick()
            waitForIdle()
            assertEquals(ThemeMode.System, FileThemeStore(file).load())
        } finally {
            dir.deleteRecursively()
        }
    }
}
