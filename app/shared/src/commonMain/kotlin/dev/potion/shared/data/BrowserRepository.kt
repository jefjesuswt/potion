package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.Artifact
import dev.potion.shared.protocol.ArtifactOpenPayload
import dev.potion.shared.protocol.BrowserHistoryAction
import dev.potion.shared.protocol.BrowserHistoryPayload
import dev.potion.shared.protocol.BrowserKeyPayload
import dev.potion.shared.protocol.BrowserMousePayload
import dev.potion.shared.protocol.BrowserNavigatePayload
import dev.potion.shared.protocol.BrowserOpenPayload
import dev.potion.shared.protocol.BrowserProjectPayload
import dev.potion.shared.protocol.BrowserSelectTabPayload
import dev.potion.shared.protocol.BrowserState
import dev.potion.shared.protocol.BrowserWatchPayload
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.Requests
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.map

/**
 * El navegador compartido de un proyecto (docs/decisions/0040): estado, fotogramas JPEG e input.
 * La pantalla tiene que llamar a [watch] cada ~20 s mientras se ve; el hub corta los fotogramas a los 60 s.
 */
class BrowserRepository(private val api: HubApi, val projectDir: String) {
    val states: Flow<BrowserState> = api.messages.filterIsInstance<HubMessage.BrowserChanged>()
        .filter { it.state.projectDir == projectDir }.map { it.state }

    val frames: Flow<HubMessage.BrowserFrame> = api.messages.filterIsInstance<HubMessage.BrowserFrame>().filter { it.projectDir == projectDir }

    val artifactChanges: Flow<Artifact> = api.messages.filterIsInstance<HubMessage.ArtifactChanged>()
        .filter { it.artifact.projectDir == projectDir }.map { it.artifact }

    suspend fun open(start: Boolean = true): BrowserState = api.call(Requests.BrowserOpen, BrowserOpenPayload(projectDir, start))
    suspend fun watch(width: Int, height: Int) { api.call(Requests.BrowserWatch, BrowserWatchPayload(projectDir, width, height)) }
    suspend fun unwatch() { api.call(Requests.BrowserUnwatch, BrowserProjectPayload(projectDir)) }
    suspend fun navigate(url: String) { api.call(Requests.BrowserNavigate, BrowserNavigatePayload(projectDir, url)) }
    suspend fun history(action: BrowserHistoryAction) { api.call(Requests.BrowserHistory, BrowserHistoryPayload(projectDir, action)) }
    suspend fun selectTab(targetId: String) { api.call(Requests.BrowserSelectTab, BrowserSelectTabPayload(projectDir, targetId)) }

    /** Un toque en (x, y) de la página: pulsar y soltar con el botón izquierdo. */
    suspend fun tap(x: Double, y: Double) {
        for (type in listOf("mousePressed", "mouseReleased")) mouse(BrowserMousePayload(projectDir, type, x, y, "left", 1))
    }

    suspend fun mouse(payload: BrowserMousePayload) { api.call(Requests.BrowserMouse, payload.copy(projectDir = projectDir)) }
    suspend fun key(key: String, text: String? = null, modifiers: Int = 0) { api.call(Requests.BrowserKey, BrowserKeyPayload(projectDir, key, text, modifiers)) }
    suspend fun artifacts(): List<Artifact> = api.call(Requests.ArtifactsList, BrowserProjectPayload(projectDir))
    suspend fun openArtifact(name: String, version: Int? = null): BrowserState = api.call(Requests.ArtifactOpen, ArtifactOpenPayload(projectDir, name, version))
}
