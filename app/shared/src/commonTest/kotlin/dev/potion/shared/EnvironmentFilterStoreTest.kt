package dev.potion.shared

import dev.potion.shared.client.HubEndpoint
import dev.potion.shared.client.InMemorySeqStore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlin.test.Test
import kotlin.test.assertEquals

/** Estado 6 de docs/features/selector-environment.md: el environment elegido se recuerda en el dispositivo. */
class EnvironmentFilterStoreTest {
    private val endpoints = object : EndpointStore {
        override fun load(): HubEndpoint? = null
        override fun save(endpoint: HubEndpoint) {}
        override fun clear() {}
    }

    @Test fun elGrafoGuardaYAlVolverAAbrirSigueElElegido() {
        val store = InMemoryEnvironmentFilterStore()
        val scope = CoroutineScope(SupervisorJob())
        try {
            val first = PotionGraph(endpoints, InMemorySeqStore(), socket = FakeHubSocket(), scope = scope, environmentFilterStore = store)
            assertEquals(EnvironmentFilter.All, first.environmentFilter.value)
            first.setEnvironmentFilter(EnvironmentFilter.Folder("/home/user/coding/kitto"))
            val reopened = PotionGraph(endpoints, InMemorySeqStore(), socket = FakeHubSocket(), scope = scope, environmentFilterStore = store)
            assertEquals(EnvironmentFilter.Folder("/home/user/coding/kitto"), reopened.environmentFilter.value)
        } finally {
            scope.cancel()
        }
    }
}
