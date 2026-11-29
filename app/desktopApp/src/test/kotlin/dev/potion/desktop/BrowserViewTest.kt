package dev.potion.desktop

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.client.HubApi
import dev.potion.shared.data.BrowserRepository
import dev.potion.shared.protocol.BrowserHistoryAction
import dev.potion.shared.protocol.BrowserHistoryPayload
import dev.potion.shared.protocol.BrowserState
import dev.potion.shared.protocol.BrowserTab
import dev.potion.shared.protocol.Empty
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.Request
import dev.potion.ui.browser.BrowserView
import dev.potion.ui.theme.PotionTheme
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlin.test.Test
import kotlin.test.assertEquals

private class FakeBrowserHub(private val initial: BrowserState) : HubApi {
    override val connection = MutableStateFlow<ConnectionState>(ConnectionState.Connected("test"))
    override val messages = MutableSharedFlow<HubMessage>(extraBufferCapacity = 32)
    val historyActions = mutableListOf<BrowserHistoryAction>()

    @Suppress("UNCHECKED_CAST")
    override suspend fun <P, R> call(request: Request<P, R>, payload: P): R = when (request.type) {
        "browser.open" -> initial
        "browser.history" -> {
            historyActions += (payload as BrowserHistoryPayload).action
            Empty
        }
        else -> Empty
    } as R
}

/** Contrato de `docs/features/browser.md` estado 1: barra con back, forward, reload, url y pantalla. */
@OptIn(ExperimentalTestApi::class)
class BrowserViewTest {
    @Test fun barraDelNavegadorTieneBackForwardReloadUrlYPantalla() = runComposeUiTest {
        val state = BrowserState(
            projectDir = "/code/potion",
            running = true,
            tabs = listOf(BrowserTab("t1", "https://example.com", "Example")),
            activeTargetId = "t1",
        )
        val hub = FakeBrowserHub(state)
        val repo = BrowserRepository(hub, "/code/potion")

        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(480.dp, 640.dp)) {
                    BrowserView(repo)
                }
            }
        }
        waitForIdle()

        onNodeWithTag("browser_back").assertIsDisplayed()
        onNodeWithTag("browser_forward").assertIsDisplayed()
        onNodeWithTag("browser_reload").assertIsDisplayed()
        onNodeWithTag("browser_url").assertIsDisplayed()
        onNodeWithTag("browser_screen").assertIsDisplayed()

        onNodeWithTag("browser_back").performClick()
        onNodeWithTag("browser_forward").performClick()
        onNodeWithTag("browser_reload").performClick()
        waitForIdle()

        assertEquals(
            listOf(BrowserHistoryAction.Back, BrowserHistoryAction.Forward, BrowserHistoryAction.Reload),
            hub.historyActions,
        )
    }
}
