package dev.potion.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.NodePairInfo
import dev.potion.shared.protocol.NodeSummary
import dev.potion.ui.components.EmptyHint
import dev.potion.ui.components.PageSection
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.SettingRow
import dev.potion.ui.components.StatusTag
import dev.potion.ui.sessions.nodeStatusText
import dev.potion.ui.sessions.runtimeDisplayName
import dev.potion.ui.theme.Potion
import kotlinx.coroutines.launch
import kotlin.time.Clock

/** Cómo leer y gestionar las máquinas (nodos) del hub. */
class NodesAccess(
    val nodes: List<NodeSummary>,
    val pair: suspend () -> NodePairInfo,
    val remove: suspend (String) -> Unit,
)

/** Detalle de una máquina: sus runtimes y la versión de Potion que corre. */
fun nodeDetail(node: NodeSummary, now: Long): String =
    (listOf(nodeStatusText(node, now)) + node.runtimes.map(::runtimeDisplayName).ifEmpty { listOf("No runtimes") } +
        listOfNotNull(node.version?.let { "v$it" })).joinToString(" · ")

/** La orden que se ejecuta en la otra máquina para emparejarla con este hub. */
fun nodePairCommand(hubUrl: String?, pin: String): String = "potion-hub node pair ${hubUrl ?: "ws://<this hub>:7317/ws"} $pin"

/** Ajustes → Hub → «Machines» (estado 8 de docs/features/sesiones.md). */
@Composable
fun NodesSection(access: NodesAccess, hubUrl: String?, connected: Boolean) {
    val scope = rememberCoroutineScope()
    var pairing by remember { mutableStateOf<NodePairInfo?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    val now = Clock.System.now().toEpochMilliseconds()
    fun run(block: suspend () -> Unit) = scope.launch {
        error = null
        runCatching { block() }.onFailure { error = it.message ?: "The hub couldn't do that." }
    }
    Column(Modifier.testTag("nodes_section")) {
        PageSection("Machines", "Other computers this hub can run sessions on. Each agent works where its code is.") {
            if (access.nodes.isEmpty()) EmptyHint("No machines paired yet.", Modifier.testTag("nodes_empty"))
            access.nodes.forEach { node ->
                Column(Modifier.testTag("node_row_${node.id}")) {
                    SettingRow(node.name, nodeDetail(node, now)) {
                        StatusTag(if (node.online) "Online" else "Offline", ok = node.online)
                        SecondaryPill("Remove", { run { access.remove(node.id) } }, Modifier.testTag("node_remove_${node.id}"), enabled = connected)
                    }
                }
            }
            SettingRow("Pair a machine", "Shows a PIN to use on the other computer") {
                SecondaryPill("Pair a machine", { run { pairing = access.pair() } }, Modifier.testTag("node_pair"), enabled = connected)
            }
            pairing?.let { p ->
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("PIN ${p.pin}", Modifier.testTag("node_pair_pin"), style = MaterialTheme.typography.titleMedium)
                    Text(
                        "On the other computer, run:",
                        style = MaterialTheme.typography.bodySmall,
                        color = Potion.colors.muted,
                    )
                    Text(nodePairCommand(hubUrl, p.pin), Modifier.testTag("node_pair_command"), style = MaterialTheme.typography.bodySmall)
                    Text("Expires in ${((p.expiresAt - now) / 60_000).coerceAtLeast(0)} min", style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted)
                }
            }
            error?.let { Text(it, Modifier.testTag("nodes_error"), style = MaterialTheme.typography.bodyMedium, color = Potion.colors.err) }
        }
    }
}
