package dev.potion.shared.protocol

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Espejo de hub/src/protocol/browser.ts: navegador compartido por proyecto y artefactos (0040). */

/** projectDir reservado del visor de artefactos del hub (su propio Chromium). */
const val ARTIFACT_VIEWER = "potion:artifact-viewer"
@Serializable data class BrowserTab(val targetId: String, val url: String, val title: String)

@Serializable data class BrowserState(
    val projectDir: String,
    val running: Boolean,
    val tabs: List<BrowserTab>,
    val activeTargetId: String? = null,
    val error: String? = null,
)

@Serializable data class ArtifactVersion(val version: Int, val createdAt: Long, val sessionId: String? = null)

@Serializable data class Artifact(
    val projectDir: String,
    val name: String,
    val title: String,
    val entry: String,
    val latest: Int,
    val versions: List<ArtifactVersion>,
)

@Serializable data class BrowserOpenPayload(val projectDir: String, val start: Boolean = true)
@Serializable data class BrowserProjectPayload(val projectDir: String)
@Serializable data class BrowserWatchPayload(val projectDir: String, val width: Int, val height: Int)
@Serializable data class BrowserNavigatePayload(val projectDir: String, val url: String)

@Serializable
enum class BrowserHistoryAction {
    @SerialName("back") Back,
    @SerialName("forward") Forward,
    @SerialName("reload") Reload,
}

@Serializable data class BrowserHistoryPayload(val projectDir: String, val action: BrowserHistoryAction)
@Serializable data class BrowserSelectTabPayload(val projectDir: String, val targetId: String)

/** `type`: mousePressed, mouseReleased, mouseMoved o mouseWheel; coordenadas en px CSS de la página. */
@Serializable data class BrowserMousePayload(
    val projectDir: String,
    val type: String,
    val x: Double,
    val y: Double,
    val button: String = "none",
    val clickCount: Int = 0,
    val deltaX: Double = 0.0,
    val deltaY: Double = 0.0,
    val modifiers: Int = 0,
)

/** `key` con nombres DOM ("Enter", "a"); `text` si escribe algo. Modificadores CDP: Alt=1, Ctrl=2, Meta=4, Shift=8. */
@Serializable data class BrowserKeyPayload(val projectDir: String, val key: String, val text: String? = null, val modifiers: Int = 0)

@Serializable data class ArtifactOpenPayload(val projectDir: String, val name: String, val version: Int? = null)

@Serializable data class ArtifactRefPayload(val projectDir: String, val name: String)
@Serializable data class ArtifactLinkPayload(val projectDir: String, val name: String, val version: Int? = null)
/** [path] es relativa al hub (). */
@Serializable data class ArtifactLink(val path: String)
/** Vista previa: PNG en base64 de esa versión. */
@Serializable data class ArtifactThumbnail(val version: Int, val data: String)
