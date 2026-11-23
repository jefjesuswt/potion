package dev.potion.desktop

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.EffortLevel
import dev.potion.shared.protocol.ModelOption
import dev.potion.shared.protocol.PermissionMode
import dev.potion.shared.protocol.Quota
import dev.potion.shared.protocol.QuotaWindow
import dev.potion.shared.protocol.RuntimeUsage
import dev.potion.shared.protocol.UsageWindow
import dev.potion.shared.protocol.SessionSettings
import dev.potion.ui.chat.Composer
import dev.potion.ui.chat.ComposerFooter
import dev.potion.ui.components.LocalActions
import dev.potion.ui.components.rememberActionRunner
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionTheme
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals

/** El compositor y su pie, sin hub: el menú de modelo con la página de esfuerzo, el de modo y el anillo de uso. */
@OptIn(ExperimentalTestApi::class)
class ComposerTest {
    private val dir = File(System.getProperty("potion.e2e.evidence") ?: System.getenv("POTION_E2E_EVIDENCE") ?: "build/composer").apply { mkdirs() }
    private val models = listOf(
        ModelOption("opus", "Opus 5.5", EffortLevel.entries),
        ModelOption("sonnet", "Sonnet 5.5", EffortLevel.entries),
        ModelOption("haiku", "Haiku 5.5"),
        ModelOption("opencode-go/deepseek-v4.1-flash", "deepseek-v4.1-flash", runtime = "opencode"),
        ModelOption("opencode-go/glm-5.3", "glm-5.3", runtime = "opencode"),
    )

    @Test fun pieComoClaudeCode() = runComposeUiTest {
        var settings = SessionSettings("opus", EffortLevel.Medium, PermissionMode.Auto)
        val now = System.currentTimeMillis() / 1000
        val quota = Quota("allowed", QuotaWindow(0.36, now + 130 * 60 + 30), QuotaWindow(0.27, now + 3 * 86_400 + 60), now)
        setContent {
            PotionTheme(dark = true) {
                CompositionLocalProvider(LocalActions provides rememberActionRunner(remember { SnackbarHostState() })) {
                    var s by remember { mutableStateOf(settings) }
                    Column(Modifier.fillMaxSize().background(Potion.colors.surface).padding(24.dp)) {
                        Composer("Kai", busy = false, enabled = true, placeholder = "Message Kai…", onSend = { _, _ -> }, onInterrupt = {})
                        ComposerFooter(s, models, contextTokens = 54_000, quota = quota, onChange = { s = it; settings = it })
                    }
                }
            }
        }
        shot(dir, "c1-compositor")

        onNodeWithContentDescription("Model and effort").performClick()
        onNodeWithText("Effort").performClick()
        onNodeWithText("Recommended").assertExists()
        shotPopup(dir, "c2-esfuerzo")
        onNodeWithText("High").performClick()
        assertEquals(EffortLevel.High, settings.effort)

        onNodeWithContentDescription("Permission mode").performClick()
        shotPopup(dir, "c3-modo")
        onNodeWithText("Plan").performClick()
        assertEquals(PermissionMode.Plan, settings.permissionMode)

        // Haiku no tiene esfuerzo: el menú sale igual, con la fila desactivada.
        onNodeWithContentDescription("Model and effort").performClick()
        onNodeWithText("Haiku 5.5").performClick()
        assertEquals(null, settings.effort)
        onNodeWithContentDescription("Model and effort").performClick()
        onNodeWithText("Not supported").assertExists()
        onNode(hasText("Effort") and hasClickAction()).assertIsNotEnabled()
        shotPopup(dir, "c5-haiku")
        onNodeWithText("Opus 5.5").performClick()

        onNodeWithContentDescription("Plan usage: 36% of the 5-hour limit").performClick()
        onNodeWithText("Resets in 2 h 10 min").assertExists()
        onNodeWithText("Resets in 3 d").assertExists()
        shotPopup(dir, "c4-uso")
    }

    /** Una persona de opencode: sus modelos por proveedor (con su esfuerzo), sus modos (agentes) y su uso, sin porcentaje. */
    @Test fun pieDeOpencode() = runComposeUiTest {
        var settings = SessionSettings("opencode-go/deepseek-v4.1-flash", null, PermissionMode.Default)
        val usage = RuntimeUsage(UsageWindow(274_583, 0.0), UsageWindow(1_250_000, 1.5))
        setContent {
            PotionTheme(dark = true) {
                var s by remember { mutableStateOf(settings) }
                Column(Modifier.fillMaxSize().background(Potion.colors.surface).padding(24.dp)) {
                    ComposerFooter(s, ocModels, contextTokens = 30_000, quota = null, onChange = { s = it; settings = it }, runtime = "opencode", usage = { usage })
                }
            }
        }
        shot(dir, "c6-opencode-pie")
        onNodeWithContentDescription("Plan usage").assertDoesNotExist()
        onNodeWithContentDescription("Model and effort").performClick()
        onNodeWithText("Opus 5.5").assertDoesNotExist()
        onNodeWithText("OpenCode Go").assertExists()
        onNodeWithText("OpenCode Zen").assertExists()
        shotPopup(dir, "c7-opencode-modelos")
        onNodeWithText("GLM 5.3").performScrollTo().performClick()
        assertEquals("opencode-go/glm-5.3", settings.model)

        onNodeWithContentDescription("Model and effort").performClick()
        // El menú se abre en el modelo elegido (abajo): la fila de esfuerzo queda arriba, fuera de vista.
        onNodeWithText("Effort").performScrollTo().performClick()
        onNodeWithText("High").performClick()
        assertEquals(EffortLevel.High, settings.effort)

        onNodeWithContentDescription("Permission mode").performClick()
        onNodeWithText("Plan agent: reads and proposes, changes nothing").assertExists()
        shotPopup(dir, "c8-opencode-modo")
        onNodeWithText("Plan").performClick()
        assertEquals(PermissionMode.Plan, settings.permissionMode)

        onNodeWithContentDescription("OpenCode usage").performClick()
        waitUntil { onAllNodes(hasText("274k tokens")).fetchSemanticsNodes().isNotEmpty() }
        onNodeWithText("1.2M tokens").assertExists()
        onNodeWithText("$1.50").assertExists()
        shotPopup(dir, "c9-opencode-uso")
    }

    // El menú se abre desplazado hasta el modelo elegido (abajo del todo), con su marca a la vista.
    @Test fun menuAbreEnElModeloElegido() = runComposeUiTest {
        val settings = SessionSettings("opencode-go/glm-5.3", null, PermissionMode.Default)
        setContent {
            PotionTheme(dark = true) {
                Column(Modifier.fillMaxSize().background(Potion.colors.surface).padding(24.dp)) {
                    ComposerFooter(settings, ocModels, contextTokens = 30_000, quota = null, onChange = {}, runtime = "opencode")
                }
            }
        }
        onNodeWithContentDescription("Model and effort").performClick()
        onNodeWithText("GLM 5.3").assertIsDisplayed()
        shotPopup(dir, "c10-menu-elegido-abajo")
    }

    // Muchos modelos, como los de opencode: el menú no debe pasar de su alto máximo.
    private val ocModels = listOf(ModelOption("opus", "Opus 5.5", EffortLevel.entries)) +
        (1..14).map { ModelOption("opencode/free-$it", "Free model $it", runtime = "opencode") } +
        listOf(
            ModelOption("opencode-go/deepseek-v4.1-flash", "DeepSeek V4.1 Flash", EffortLevel.entries, runtime = "opencode"),
            ModelOption("opencode-go/glm-5.3", "GLM 5.3", EffortLevel.entries, runtime = "opencode"),
        )
}
