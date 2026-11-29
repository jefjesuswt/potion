package dev.potion.shared

import dev.potion.shared.client.HubEndpoint
import dev.potion.shared.client.InMemorySeqStore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ThemeStoreTest {
    @Test fun themeModeResolvesDarkAndParsesCodes() {
        assertTrue(ThemeMode.System.isDark(systemDark = true))
        assertFalse(ThemeMode.System.isDark(systemDark = false))
        assertTrue(ThemeMode.Dark.isDark(systemDark = false))
        assertFalse(ThemeMode.Light.isDark(systemDark = true))

        assertEquals(ThemeMode.Dark, ThemeMode.fromCode("dark\n"))
        assertEquals(ThemeMode.Light, ThemeMode.fromCode(" LIGHT "))
        assertEquals(ThemeMode.System, ThemeMode.fromCode("unknown"))
        assertEquals(ThemeMode.System, ThemeMode.fromCode(null))
    }

    @Test fun graphLoadsAndPersistsThemePreference() {
        val store = InMemoryThemeStore(ThemeMode.Light)
        val scope = CoroutineScope(SupervisorJob())
        val endpoints = object : EndpointStore {
            override fun load(): HubEndpoint? = null
            override fun save(endpoint: HubEndpoint) {}
            override fun clear() {}
        }
        val graph = PotionGraph(endpoints, InMemorySeqStore(), socket = FakeHubSocket(), scope = scope, themeStore = store)
        try {
            assertEquals(ThemeMode.Light, graph.theme.value)
            graph.setTheme(ThemeMode.Dark)
            assertEquals(ThemeMode.Dark, graph.theme.value)
            assertEquals(ThemeMode.Dark, store.load())
        } finally {
            scope.cancel()
        }
    }
}
