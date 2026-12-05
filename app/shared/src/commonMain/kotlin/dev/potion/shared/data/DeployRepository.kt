package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.DeployInfo
import dev.potion.shared.protocol.DeployStartPayload
import dev.potion.shared.protocol.Requests

/** Autodespliegue del hub (docs/features/actualizar.md): versión en marcha, comprobar `main` y lanzar `deploy.ts`. */
class DeployRepository(private val api: HubApi) {
    suspend fun status(): DeployInfo = api.call(Requests.DeployStatus, Requests.NoPayload)

    suspend fun check(): DeployInfo = api.call(Requests.DeployCheck, Requests.NoPayload)

    suspend fun start(desktop: Boolean = false) {
        api.call(Requests.DeployStart, DeployStartPayload(desktop))
    }
}
