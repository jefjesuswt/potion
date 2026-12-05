package dev.potion.shared.protocol

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Espejo de hub/src/protocol/deploy.ts: autodespliegue (docs/features/actualizar.md). */
@Serializable
enum class DeployState {
    @SerialName("running") Running,
    @SerialName("done") Done,
    @SerialName("failed") Failed,
}

@Serializable
data class DeployNodeResult(val name: String, val result: String, val error: String? = null)

@Serializable
data class DeployRun(
    val state: DeployState,
    val step: String? = null,
    val commit: String? = null,
    val from: String? = null,
    val startedAt: Long,
    val endedAt: Long? = null,
    val error: String? = null,
    val nodes: List<DeployNodeResult>? = null,
)

@Serializable
data class DeployInfo(
    val commit: String,
    val version: String,
    val available: Boolean,
    val behind: Int?,
    val latest: String?,
    val status: DeployRun?,
)

@Serializable
data class DeployStartPayload(val desktop: Boolean = false)

@Serializable
data class DeployStarted(val started: Boolean)
