package dev.potion.desktop

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.runComposeUiTest
import dev.potion.shared.protocol.PermissionRequest
import dev.potion.ui.chat.PermissionCard
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test

/** Blast radius (docs/features/blast-radius.md): la tarjeta de permiso dice qué se perdería. */
@OptIn(ExperimentalTestApi::class)
class BlastRadiusCardTest {
    @Test
    fun theCardShowsWhatAllowingItWouldLose() = runComposeUiTest {
        val request = PermissionRequest(
            requestId = "pr-1", sessionId = "s", personaId = "kai", toolName = "Bash",
            inputSummary = "rm -rf build", defaultToNo = true, canRemember = true,
            impact = "rm deletes 2 files (8 KB): build", createdAt = 1,
        )
        setContent { PotionTheme { PermissionCard(request, onRespond = { _, _ -> }) } }
        onNodeWithTag("perm_impact").assertIsDisplayed().assertTextEquals("rm deletes 2 files (8 KB): build")
        onNodeWithText("rm -rf build").assertIsDisplayed()
    }
}
