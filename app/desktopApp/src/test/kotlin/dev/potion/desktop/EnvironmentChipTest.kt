package dev.potion.desktop

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.size
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTouchInput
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
import dev.potion.shared.data.WorkspaceRepository
import dev.potion.shared.protocol.EffortLevel
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.ModelOption
import dev.potion.shared.protocol.PermissionMode
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.Request
import dev.potion.shared.protocol.Requests
import dev.potion.shared.protocol.SessionEvent
import dev.potion.shared.protocol.SessionEventEnvelope
import dev.potion.shared.protocol.SessionSettings
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.protocol.WorkspaceChanges
import dev.potion.ui.chat.ChatDeps
import dev.potion.ui.chat.ChatScreen
import dev.potion.ui.chat.ComposerFooter
import dev.potion.ui.chat.EnvironmentLabel
import dev.potion.ui.chat.environmentLabel
import dev.potion.ui.components.LocalActions
import dev.potion.ui.components.rememberActionRunner
import dev.potion.ui.settings.HubInfo
import dev.potion.ui.settings.KnowledgeAccess
import dev.potion.ui.settings.SettingsSection
import dev.potion.ui.settings.SettingsSectionContent
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlin.test.Test

/** Estados 1 a 6 de docs/features/pie-del-compositor.md y versión del hub en Ajustes → Hub. */
@OptIn(ExperimentalTestApi::class)
class EnvironmentChipTest {
    private val models = listOf(ModelOption("opus", "Opus 5.5", EffortLevel.entries))
    private val settings = SessionSettings("opus", EffortLevel.Medium, PermissionMode.Auto)

    @Test fun estado1RepoGitEnEscritorioAncho() = runComposeUiTest {
        val env = environmentLabel("/home/u/potion", WorkspaceChanges("/home/u/potion", isGit = true, branch = "main", worktree = false))
        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(720.dp, 120.dp).background(Potion.colors.surface)) {
                    ComposerFooter(settings, models, contextTokens = 10_000, quota = null, onChange = {}, environment = env)
                }
            }
        }
        onNodeWithTag("env_folder").assertIsDisplayed()
        onNodeWithText("potion").assertIsDisplayed()
        onNodeWithTag("env_branch").assertIsDisplayed()
        onNodeWithText("main").assertIsDisplayed()
        onNodeWithTag("env_worktree").assertDoesNotExist()
    }

    @Test fun estado2WorktreeConTooltip() = runComposeUiTest {
        val env = environmentLabel("/home/u/.potion/worktrees/c1", WorkspaceChanges("/home/u/.potion/worktrees/c1", isGit = true, branch = "potion/c1", worktree = true))
        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(720.dp, 120.dp).background(Potion.colors.surface)) {
                    ComposerFooter(settings, models, contextTokens = 10_000, quota = null, onChange = {}, environment = env)
                }
            }
        }
        onNodeWithTag("env_folder").assertIsDisplayed()
        onNodeWithTag("env_branch").assertIsDisplayed()
        onNodeWithText("potion/c1").assertIsDisplayed()
        onNodeWithTag("env_worktree").assertIsDisplayed()
        onNodeWithTag("env_worktree").performTouchInput { longClick() }
        onNodeWithTag("env_worktree_tip").assertIsDisplayed()
        onNodeWithText("Worktree").assertIsDisplayed()
    }

    @Test fun estado3CarpetaSinGitYEstado4SinEntorno() = runComposeUiTest {
        val plain = environmentLabel("/home/u/notes", WorkspaceChanges("/home/u/notes", isGit = false))
        val none = environmentLabel("/home/u/.potion/chats")
        setContent {
            PotionTheme(dark = true) {
                Column(Modifier.size(720.dp, 200.dp).background(Potion.colors.surface)) {
                    ComposerFooter(settings, models, contextTokens = 0, quota = null, onChange = {}, environment = plain)
                    ComposerFooter(settings, models, contextTokens = 0, quota = null, onChange = {}, environment = none)
                }
            }
        }
        onNodeWithText("notes").assertIsDisplayed()
        onNodeWithText("No environment").assertIsDisplayed()
        onNodeWithTag("env_branch").assertDoesNotExist()
    }

    @Test fun estado5CompactoEnMovilSoloIconosYTooltipAlMantenerPulsado() = runComposeUiTest {
        val env = EnvironmentLabel(folder = "potion", branch = "potion/c1", worktree = true)
        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(360.dp, 120.dp).background(Potion.colors.surface)) {
                    ComposerFooter(settings, models, contextTokens = 10_000, quota = null, onChange = {}, environment = env, compactEnvironment = true)
                }
            }
        }
        onNodeWithTag("env_folder").assertIsDisplayed()
        onNodeWithTag("env_branch").assertIsDisplayed()
        onNodeWithTag("env_worktree").assertIsDisplayed()
        onNodeWithText("potion").assertDoesNotExist()
        onNodeWithText("potion/c1").assertDoesNotExist()
        // La parte derecha sigue visible y sin recortarse.
        onNodeWithContentDescription("Model and effort").assertIsDisplayed()
        onNodeWithContentDescription("Permission mode").assertIsDisplayed()

        onNodeWithTag("env_folder").performTouchInput { longClick() }
        onNodeWithTag("env_folder_tip").assertIsDisplayed()
        onNodeWithText("potion").assertIsDisplayed()
    }

    @Test fun estado6CambiaLaRamaAlTerminarElTurno() = runComposeUiTest {
        var currentBranch = "main"
        val messages = MutableSharedFlow<HubMessage>(extraBufferCapacity = 32)
        val fakeHub = object : HubApi {
            override val connection = MutableStateFlow<ConnectionState>(ConnectionState.Connected("0.26.0", "0.1.0"))
            override val messages = messages
            @Suppress("UNCHECKED_CAST")
            override suspend fun <P, R> call(request: Request<P, R>, payload: P): R = when (request) {
                Requests.SessionChanges -> WorkspaceChanges("/home/u/potion", isGit = true, branch = currentBranch, worktree = false) as R
                Requests.SessionHistory -> emptyList<SessionEventEnvelope>() as R
                Requests.BoardGet -> emptyList<Any>() as R
                Requests.QuestionsList -> emptyList<Any>() as R
                Requests.ModelsList -> models as R
                Requests.SessionsList -> emptyList<Any>() as R
                Requests.PermissionsList -> emptyList<Any>() as R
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
                WorkspaceRepository(fakeHub),
                attachments = dev.potion.desktop.testAttachments(),
            )
            val session = SessionSummary("s1", "kai", "/home/u/potion", "Chat", SessionState.Idle, model = "opus", createdAt = 1, updatedAt = 2)
            val kai = PersonaSummary("kai", "Kai", "worker", "opus")
            setContent {
                PotionTheme(dark = true) {
                    CompositionLocalProvider(LocalActions provides rememberActionRunner(SnackbarHostState())) {
                        Box(Modifier.size(800.dp, 600.dp)) {
                            ChatScreen(session, kai, deps, connected = true, wide = true)
                        }
                    }
                }
            }
            waitUntil(timeoutMillis = 3_000) { onAllNodesWithTextSafe("main") }
            onNodeWithText("main").assertIsDisplayed()

            currentBranch = "feature-x"
            val turnEnd = SessionEvent.TurnEnd(
                outcome = SessionEvent.TurnEnd.Outcome.Success,
                numTurns = 1,
                costUsd = 0.0,
                usage = dev.potion.shared.protocol.Usage(0, 0, 0, 0),
            )
            messages.tryEmit(HubMessage.Event(SessionEventEnvelope(seq = 1, sessionId = "s1", ts = 10, event = turnEnd)))
            waitUntil(timeoutMillis = 3_000) { onAllNodesWithTextSafe("feature-x") }
            onNodeWithText("feature-x").assertIsDisplayed()
        } finally {
            scope.cancel()
        }
    }

    @Test fun ajustesHubMuestraPotionVersionYFallback() = runComposeUiTest {
        setContent {
            PotionTheme(dark = true) {
                Column(Modifier.size(640.dp, 400.dp).background(Potion.colors.bg)) {
                    SettingsSectionContent(
                        SettingsSection.Hub,
                        emptyList(),
                        emptyList(),
                        HubInfo("ws://127.0.0.1:7317/ws", ConnectionState.Connected("0.26.0", "0.1.0")),
                        KnowledgeAccess({ "" }, {}),
                    )
                }
            }
        }
        onNodeWithTag("service_hub_meta").assertIsDisplayed()
        onNodeWithText("Potion 0.1.0").assertIsDisplayed()
        onNodeWithText("Protocol v0.26.0").assertIsDisplayed()
    }

    @Test fun ajustesHubFallbackSinPotionVersion() = runComposeUiTest {
        setContent {
            PotionTheme(dark = true) {
                Column(Modifier.size(640.dp, 400.dp).background(Potion.colors.bg)) {
                    SettingsSectionContent(
                        SettingsSection.Hub,
                        emptyList(),
                        emptyList(),
                        HubInfo("ws://127.0.0.1:7317/ws", ConnectionState.Connected("0.25.0", null)),
                        KnowledgeAccess({ "" }, {}),
                    )
                }
            }
        }
        onNodeWithTag("service_hub_meta").assertIsDisplayed()
        onNodeWithText("v0.25.0").assertIsDisplayed()
    }

    private fun androidx.compose.ui.test.ComposeUiTest.onAllNodesWithTextSafe(text: String): Boolean =
        runCatching { onNodeWithText(text).fetchSemanticsNode(); true }.getOrDefault(false)
}
