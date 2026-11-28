package dev.potion.shared.protocol

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Espejo de hub/src/protocol/search.ts: estado y control de SearXNG local. */
@Serializable
enum class SearchServiceState {
    @SerialName("running") Running,
    @SerialName("stopped") Stopped,
    @SerialName("not_installed") NotInstalled,
}

@Serializable
data class SearchStatus(
    val url: String,
    val state: SearchServiceState,
    val autostart: Boolean,
)

@Serializable
enum class SearchControlAction {
    @SerialName("start") Start,
    @SerialName("stop") Stop,
    @SerialName("restart") Restart,
}

@Serializable
data class SearchControlPayload(val action: SearchControlAction)
