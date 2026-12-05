package dev.potion.desktop

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.runComposeUiTest
import dev.potion.shared.protocol.SearchControlAction
import dev.potion.shared.protocol.SearchServiceState
import dev.potion.shared.protocol.SearchStatus
import dev.potion.ui.settings.SearchServiceAccess
import dev.potion.ui.settings.SearchServiceRow
import dev.potion.ui.settings.searchRowView
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** docs/features/servicios-locales.md: SearXNG desde el móvil (estados 1, 2, 3 y 6). */
@OptIn(ExperimentalTestApi::class)
class SearchServiceRowTest {
    private val url = "http://127.0.0.1:8888"

    @Test
    fun cadaEstadoMuestraSusBotones() {
        assertEquals(listOf(SearchControlAction.Restart, SearchControlAction.Stop), searchRowView(true, SearchStatus(url, SearchServiceState.Running, true))?.actions)
        assertEquals(listOf(SearchControlAction.Start), searchRowView(true, SearchStatus(url, SearchServiceState.Stopped, true))?.actions)
        val missing = searchRowView(true, SearchStatus(url, SearchServiceState.NotInstalled, false))!!
        assertEquals("Not installed", missing.pill)
        assertEquals(emptyList(), missing.actions)
        assertEquals("Unknown", searchRowView(false, null)?.pill)
        assertNull(searchRowView(true, null))
    }

    @Test
    fun pararYArrancarPasanPorElHub() = runComposeUiTest {
        val calls = mutableListOf<SearchControlAction>()
        var state = SearchServiceState.Running
        val access = SearchServiceAccess(
            status = { SearchStatus(url, state, true) },
            control = { a ->
                calls += a
                state = if (a == SearchControlAction.Stop) SearchServiceState.Stopped else SearchServiceState.Running
                SearchStatus(url, state, true)
            },
        )
        setContent { PotionTheme { Column { SearchServiceRow(access, connected = true) } } }
        onNodeWithText("Running").assertIsDisplayed()
        onNodeWithTag("service_search_url").assertIsDisplayed()
        onNodeWithTag("service_search_stop").performClick()
        waitUntil { onAllNodesWithText("Stopped").fetchSemanticsNodes().isNotEmpty() }
        onNodeWithTag("service_search_start").performClick()
        waitUntil { onAllNodesWithText("Running").fetchSemanticsNodes().isNotEmpty() }
        assertEquals(listOf(SearchControlAction.Stop, SearchControlAction.Start), calls)
    }

    @Test
    fun unFalloSeMuestra() = runComposeUiTest {
        val access = SearchServiceAccess(
            status = { SearchStatus(url, SearchServiceState.Stopped, true) },
            control = { error("podman: container not found") },
        )
        setContent { PotionTheme { Column { SearchServiceRow(access, connected = true) } } }
        onNodeWithTag("service_search_start").performClick()
        waitUntil { onAllNodesWithTag("services_error").fetchSemanticsNodes().isNotEmpty() }
        onNodeWithText("podman: container not found").assertIsDisplayed()
    }
}
