package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.Requests
import dev.potion.shared.protocol.SearchControlAction
import dev.potion.shared.protocol.SearchControlPayload
import dev.potion.shared.protocol.SearchStatus

/** SearXNG del hub (docs/features/servicios-locales.md): el hub lo arranca y lo para, así que también vale desde el móvil. */
class SearchServiceRepository(private val api: HubApi) {
    suspend fun status(): SearchStatus = api.call(Requests.SearchStatus, Requests.NoPayload)

    suspend fun control(action: SearchControlAction): SearchStatus =
        api.call(Requests.SearchControl, SearchControlPayload(action))
}
