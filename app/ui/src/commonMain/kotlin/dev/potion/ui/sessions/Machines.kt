package dev.potion.ui.sessions

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.NodeSummary
import dev.potion.ui.components.PillSize
import dev.potion.ui.components.SegmentChip
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone

/** Nombre de la máquina del hub principal: los clientes no saben su nombre de host. */
const val MAIN_MACHINE = "This machine"

/** Clave de filtro de la máquina del hub (las sesiones sin `nodeId`). */
const val MAIN_MACHINE_KEY = ""

/** Una máquina donde pueden correr sesiones: la del hub (`nodeId` null) o un nodo emparejado. */
data class Machine(val nodeId: String?, val name: String, val online: Boolean) {
    val key: String get() = nodeId ?: MAIN_MACHINE_KEY
}

/** La máquina del hub y los nodos, en ese orden. Sin nodos, solo hay una máquina y la app no la nombra. */
fun machines(nodes: List<NodeSummary>): List<Machine> =
    listOf(Machine(null, MAIN_MACHINE, true)) + nodes.map { Machine(it.id, it.name, it.online) }

fun machineOf(nodeId: String?, nodes: List<NodeSummary>): Machine =
    if (nodeId == null) Machine(null, MAIN_MACHINE, true)
    else nodes.firstOrNull { it.id == nodeId }?.let { Machine(it.id, it.name, it.online) } ?: Machine(nodeId, "Removed machine", false)

/** «laptop» o «laptop · offline» (estado 7); null con una sola máquina. */
fun machineLabel(nodeId: String?, nodes: List<NodeSummary>): String? {
    if (nodes.isEmpty()) return null
    val m = machineOf(nodeId, nodes)
    return if (m.online) m.name else "${m.name} · offline"
}

/** Aviso del compositor con la máquina apagada (estado 7). */
fun offlineComposerText(name: String) = "$name is offline. The conversation continues when it reconnects."

/** «Online» u «Offline · seen 5 min ago» (estado 8). */
fun nodeStatusText(node: NodeSummary, now: Long): String = when {
    node.online -> "Online"
    node.lastSeenAt == null -> "Offline · never connected"
    else -> "Offline · seen ${seenAgo(now - node.lastSeenAt!!)}"
}

private fun seenAgo(ms: Long): String {
    val min = (ms / 60_000).coerceAtLeast(0)
    return when {
        min < 1 -> "just now"
        min < 60 -> "$min min ago"
        min < 48 * 60 -> "${min / 60} h ago"
        else -> "${min / (24 * 60)} days ago"
    }
}

/** Insignia de máquina de una fila o cabecera (`loose_machine` o `loose_machine_offline`). */
@Composable
fun MachineBadge(nodeId: String?, nodes: List<NodeSummary>, modifier: Modifier = Modifier) {
    val label = machineLabel(nodeId, nodes) ?: return
    val online = machineOf(nodeId, nodes).online
    StatusPill(
        text = label,
        tone = if (online) Tone.Neutral else Tone.Warn,
        modifier = modifier.semantics(mergeDescendants = true) {}.testTag(if (online) "loose_machine" else "loose_machine_offline"),
        size = PillSize.Small,
    )
}

/** Filtro por máquina (estado 1), solo con más de una máquina. [selected] es una [Machine.key] o null (todas). */
@Composable
fun MachineFilterStrip(nodes: List<NodeSummary>, selected: String?, onSelect: (String?) -> Unit) {
    if (nodes.isEmpty()) return
    Row(
        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 2.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SegmentChip("All machines", selected = selected == null, modifier = Modifier.testTag("loose_filter_machine_all")) { onSelect(null) }
        machines(nodes).forEach { m ->
            SegmentChip(
                text = if (m.online) m.name else "${m.name} · offline",
                selected = selected == m.key,
                modifier = Modifier.testTag("loose_filter_machine_${m.nodeId ?: "main"}"),
            ) { onSelect(m.key) }
        }
    }
}
