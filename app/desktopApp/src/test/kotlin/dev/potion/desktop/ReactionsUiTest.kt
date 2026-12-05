package dev.potion.desktop

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.PlayfulMode
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.client.HubError
import dev.potion.shared.protocol.MemoryProposal
import dev.potion.shared.protocol.MemoryProposalDecision
import dev.potion.shared.protocol.MemoryProposalStatus
import dev.potion.shared.protocol.PersonaProfile
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.components.ReactionHost
import dev.potion.ui.playful.REACTION_MS
import dev.potion.ui.playful.Reactions
import dev.potion.ui.playful.withReactions
import dev.potion.ui.settings.HubInfo
import dev.potion.ui.settings.KnowledgeAccess
import dev.potion.ui.settings.SettingsPane
import dev.potion.ui.settings.SettingsSection
import dev.potion.ui.settings.SettingsSectionContent
import dev.potion.ui.theme.PotionTheme
import kotlinx.coroutines.flow.MutableStateFlow
import java.io.File
import kotlin.io.path.createTempDirectory
import kotlin.test.Test
import kotlin.test.assertEquals

/** `docs/features/ludico.md`, fase 1: estados esperados 1–6 en Ajustes → Knowledge y General. */
@OptIn(ExperimentalTestApi::class)
class ReactionsUiTest {
    private val kai = PersonaSummary("kai", "Kai", "worker", "sonnet", memoryChars = 20)
    private val hub = HubInfo("ws://127.0.0.1:7317/ws", ConnectionState.Connected("1.0"))

    private fun proposal(id: String, replaces: List<String> = emptyList()) =
        MemoryProposal(id, "kai", "s1", "- line $id", "why", MemoryProposalStatus.Pending, 1L, replaces = replaces)

    private fun access(proposals: MutableStateFlow<List<MemoryProposal>> = MutableStateFlow(emptyList()), failSave: Boolean = false) = KnowledgeAccess(
        loadUser = { "" },
        saveUser = {},
        loadPersona = { id -> PersonaProfile(id = id, name = "Kai", role = "worker", model = "sonnet", memory = "- run tests") },
        savePersona = { if (failSave) throw HubError("memory_full", "MEMORY.md is full.") },
        proposals = proposals,
        resolveProposal = { id, decision ->
            val status = if (decision == MemoryProposalDecision.Approve) MemoryProposalStatus.Approved else MemoryProposalStatus.Rejected
            proposals.value.first { it.id == id }.copy(status = status).also { done -> proposals.value = proposals.value.filterNot { it.id == id } + done }
        },
    )

    /** Knowledge con las reacciones conectadas como en la app, y el chip debajo. */
    private fun ComposeUiTest.knowledge(mode: PlayfulMode, access: KnowledgeAccess) = setContent {
        PotionTheme(dark = true) {
            val scope = rememberCoroutineScope()
            val reactions = remember { Reactions(scope, { mode }) { id -> kai.takeIf { it.id == id } } }
            val reacting = remember { access.withReactions(reactions) }
            Column {
                Box(Modifier.size(960.dp, 700.dp)) {
                    SettingsPane(SettingsSection.Knowledge) { section -> SettingsSectionContent(section, listOf(kai), emptyList(), hub, reacting) }
                }
                ReactionHost(reactions)
            }
        }
    }

    private fun ComposeUiTest.saveKaiMemory() {
        onNodeWithTag("knowledge_persona_kai").performScrollTo().performClick()
        waitForIdle()
        onNodeWithTag("knowledge_memory_input_kai").performScrollTo().performTextClearance()
        onNodeWithTag("knowledge_memory_input_kai").performTextInput("- keep tests green")
        onNodeWithTag("knowledge_save_kai").performScrollTo().performClick()
        waitUntil { onAllNodesWithTag("reaction_chip").fetchSemanticsNodes().isNotEmpty() }
    }

    private fun ComposeUiTest.mascotDoes(what: String) =
        assertEquals(1, onAllNodesWithTag("reaction_mascot", useUnmergedTree = true).fetchSemanticsNodes().count { hasStateDescription(what).matches(it) })

    @Test fun estado1FullMascotaConAccionYVozDeSuClase() = runComposeUiTest {
        knowledge(PlayfulMode.Full, access())
        saveKaiMemory()
        mascotDoes("Nod")
        onNodeWithTag("reaction_text", useUnmergedTree = true).assertTextEquals("Filed in my toolbox.")
        mainClock.autoAdvance = false
        mainClock.advanceTimeBy(REACTION_MS + 100)
        waitForIdle()
        assertEquals(0, onAllNodesWithTag("reaction_chip").fetchSemanticsNodes().size)
    }

    @Test fun estado2SubtleMascotaQuietaYFraseBase() = runComposeUiTest {
        knowledge(PlayfulMode.Subtle, access())
        saveKaiMemory()
        mascotDoes("still")
        onNodeWithTag("reaction_text", useUnmergedTree = true).assertTextEquals("Got it, I'll remember.")
    }

    @Test fun estado3OffSinMascotaYSaved() = runComposeUiTest {
        knowledge(PlayfulMode.Off, access())
        saveKaiMemory()
        assertEquals(0, onAllNodesWithTag("reaction_mascot", useUnmergedTree = true).fetchSemanticsNodes().size)
        onNodeWithTag("reaction_text", useUnmergedTree = true).assertTextEquals("Saved")
    }

    @Test fun estado4VariasSeguidasDejanUnSoloChipConLaUltima() = runComposeUiTest {
        val proposals = MutableStateFlow(listOf(proposal("p1"), proposal("p2", replaces = listOf("- old"))))
        knowledge(PlayfulMode.Subtle, access(proposals))
        onNodeWithTag("memory_approve_p1").performScrollTo().performClick()
        waitUntil { onAllNodesWithTag("reaction_chip").fetchSemanticsNodes().isNotEmpty() }
        onNodeWithTag("reaction_text", useUnmergedTree = true).assertTextEquals("Learned something new!")
        onNodeWithTag("memory_approve_p2").performScrollTo().performClick()
        waitUntil { onAllNodesWithTag("memory_approve_p2").fetchSemanticsNodes().isEmpty() }
        assertEquals(1, onAllNodesWithTag("reaction_chip").fetchSemanticsNodes().size)
        onNodeWithTag("reaction_text", useUnmergedTree = true).assertTextEquals("Lighter memory, same wisdom.")
    }

    @Test fun estado5UnErrorNoReacciona() = runComposeUiTest {
        knowledge(PlayfulMode.Full, access(failSave = true))
        onNodeWithTag("knowledge_persona_kai").performScrollTo().performClick()
        waitForIdle()
        onNodeWithTag("knowledge_save_kai").performScrollTo().performClick()
        waitUntil { onAllNodesWithTag("knowledge_memory_error").fetchSemanticsNodes().isNotEmpty() }
        assertEquals(0, onAllNodesWithTag("reaction_chip").fetchSemanticsNodes().size)
    }

    @Test fun estado6AjustePorDefectoSubtleYSeGuarda() = runComposeUiTest {
        val dir = createTempDirectory("potion-playful-test").toFile()
        try {
            val file = File(dir, "playful-mode")
            assertEquals(PlayfulMode.Subtle, FilePlayfulModeStore(file).load())
            setContent { GeneralWithStore(FilePlayfulModeStore(file)) }
            onNodeWithTag("settings_playful_mode").assertIsDisplayed()
            onNodeWithTag("settings_playful_mode_subtle").assertIsSelected()
            onNodeWithTag("settings_playful_mode_full").performClick()
            waitForIdle()
            onNodeWithTag("settings_playful_mode_full").assertIsSelected()
            assertEquals(PlayfulMode.Full, FilePlayfulModeStore(file).load())
            onNodeWithTag("settings_playful_mode_off").performClick()
            waitForIdle()
            assertEquals(PlayfulMode.Off, FilePlayfulModeStore(file).load())
        } finally {
            dir.deleteRecursively()
        }
    }

    @Composable
    private fun GeneralWithStore(store: FilePlayfulModeStore) {
        var mode by remember { mutableStateOf(store.load()) }
        PotionTheme(dark = true) {
            Box(Modifier.size(960.dp, 640.dp)) {
                SettingsPane(SettingsSection.General) { section ->
                    SettingsSectionContent(
                        section, listOf(kai), emptyList(), hub, KnowledgeAccess({ "" }, {}),
                        playful = mode, onSetPlayful = { store.save(it); mode = it },
                    )
                }
            }
        }
    }
}
