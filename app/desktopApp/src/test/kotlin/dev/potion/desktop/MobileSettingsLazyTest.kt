package dev.potion.desktop

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.settings.AllSettings
import dev.potion.ui.settings.HubInfo
import dev.potion.ui.settings.KnowledgeAccess
import dev.potion.ui.settings.SettingsDialog
import dev.potion.ui.settings.SettingsSection
import dev.potion.ui.settings.mobileSettingsItems
import dev.potion.ui.settings.rememberKnowledgeSectionState
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

@OptIn(ExperimentalTestApi::class)
class MobileSettingsLazyTest {
    private val personas = (1..6).map { i ->
        PersonaSummary("p$i", "Persona $i", if (i == 1) "coordinador" else "worker", "sonnet", memoryChars = 200 * i)
    }

    @Test fun mobileAllSettingsDefersOffscreenSectionsUntilScrolled() = runComposeUiTest {
        val composed = mutableSetOf<SettingsSection>()
        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(390.dp, 780.dp)) {
                    AllSettings(onBack = {}) {
                        items(dev.potion.ui.settings.mobileSettingsSections.size, key = { dev.potion.ui.settings.mobileSettingsSections[it].name }) { i ->
                            val section = dev.potion.ui.settings.mobileSettingsSections[i]
                            composed += section
                            androidx.compose.foundation.layout.Column(
                                verticalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(18.dp),
                            ) {
                                dev.potion.ui.settings.SettingsSectionContent(
                                    section, personas, emptyList(),
                                    HubInfo("ws://127.0.0.1:7317/ws", ConnectionState.Connected("1.0")),
                                    KnowledgeAccess({ "Short profile" }, {}),
                                )
                            }
                        }
                    }
                }
            }
        }
        waitForIdle()

        assertTrue(SettingsSection.General in composed, "top section must compose immediately")
        assertFalse(SettingsSection.Notifications in composed, "offscreen Notifications must not compose on open")
        assertFalse(SettingsSection.Hub in composed, "offscreen Hub must not compose on open")

        onNodeWithTag("mobile_settings_list").performScrollToNode(hasText("Switch hub"))
        waitForIdle()
        assertTrue(SettingsSection.Hub in composed, "Hub must compose once scrolled into view")
        onNodeWithText("Switch hub").assertIsDisplayed()
    }

    @Test fun mobileSettingsItemsSplitsKnowledgeAndScrollsToHub() = runComposeUiTest {
        val access = KnowledgeAccess({ "Concise replies." }, {})
        setContent {
            PotionTheme(dark = false) {
                Box(Modifier.size(390.dp, 780.dp)) {
                    val state = rememberKnowledgeSectionState(access)
                    AllSettings(onBack = {}) {
                        mobileSettingsItems(
                            personas, emptyList(),
                            HubInfo("ws://127.0.0.1:7317/ws", ConnectionState.Connected("1.0")),
                            access, state,
                        )
                    }
                }
            }
        }
        waitForIdle()

        onNodeWithTag("theme_choice_system").assertIsDisplayed()
        onNodeWithTag("mobile_settings_list").performScrollToNode(hasText("Switch hub"))
        waitForIdle()
        onNodeWithText("Switch hub").assertIsDisplayed()
    }
}
