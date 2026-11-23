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
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.EffortLevel
import dev.potion.shared.protocol.ModelOption
import dev.potion.shared.protocol.PermissionMode
import dev.potion.shared.protocol.Quota
import dev.potion.shared.protocol.QuotaWindow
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
}
