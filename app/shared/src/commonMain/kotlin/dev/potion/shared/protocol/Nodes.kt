package dev.potion.shared.protocol

import kotlinx.serialization.Serializable

/** Una máquina emparejada como nodo del hub principal (hub/src/protocol/nodes.ts, decisión 0046). */
@Serializable
data class NodeSummary(
    val id: String,
    val name: String,
    val online: Boolean,
    val lastSeenAt: Long? = null,
    val version: String? = null,
    val runtimes: List<String> = emptyList(),
)

/** PIN temporal para emparejar una máquina: `potion-hub node pair <ws://…/ws> <PIN>` en ella. */
@Serializable
data class NodePairInfo(val pin: String, val expiresAt: Long)

@Serializable
data class NodeRemovePayload(val nodeId: String)
