package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.NodePairInfo
import dev.potion.shared.protocol.NodeRemovePayload
import dev.potion.shared.protocol.NodeSummary
import dev.potion.shared.protocol.Requests
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Máquinas emparejadas con el hub (`nodes.*`). La lista se mantiene al día con `nodes.changed`. */
class NodeRepository(private val api: HubApi, scope: CoroutineScope) {
    private val _nodes = MutableStateFlow<List<NodeSummary>>(emptyList())
    val nodes: StateFlow<List<NodeSummary>> = _nodes.asStateFlow()

    init {
        scope.onMessage(api) { msg -> if (msg is HubMessage.NodesChanged) _nodes.value = msg.nodes }
        scope.onEachConnect(api) { refresh() }
    }

    suspend fun refresh() {
        _nodes.value = api.call(Requests.NodesList, Requests.NoPayload)
    }

    suspend fun createPairing(): NodePairInfo = api.call(Requests.NodePairCreate, Requests.NoPayload)

    suspend fun remove(nodeId: String) {
        api.call(Requests.NodeRemove, NodeRemovePayload(nodeId))
        _nodes.value = _nodes.value.filterNot { it.id == nodeId }
    }
}
