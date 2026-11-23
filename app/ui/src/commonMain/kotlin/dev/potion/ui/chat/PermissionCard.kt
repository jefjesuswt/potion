package dev.potion.ui.chat

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.PermissionDecision
import dev.potion.shared.protocol.PermissionRequest
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import dev.potion.ui.theme.monoFamily

/**
 * Tarjeta de permiso. Con `defaultToNo` (comando destructivo) lo destacado es Denegar
 * y aprobar pide un segundo toque: nunca se aprueba de un toque por accidente.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PermissionCard(
    request: PermissionRequest,
    onRespond: (PermissionDecision, remember: Boolean) -> Unit,
    modifier: Modifier = Modifier,
    personaName: String? = null,
) {
    val c = Potion.colors
    var confirming by remember(request.requestId) { mutableStateOf(false) }
    Column(
        modifier.fillMaxWidth()
            .background(c.warnBg, PotionShapes.md)
            .border(1.dp, c.warnFill.copy(alpha = 0.5f), PotionShapes.md)
            .padding(14.dp)
            .semantics { liveRegion = LiveRegionMode.Polite },
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            "${personaName ?: "El agente"} pide permiso · ${request.displayName ?: request.toolName}",
            style = MaterialTheme.typography.labelLarge, color = c.warn,
        )
        request.description?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }
        Text(
            request.inputSummary,
            style = MaterialTheme.typography.bodyMedium.copy(fontFamily = monoFamily()),
            modifier = Modifier.fillMaxWidth().background(c.surface, PotionShapes.sm).padding(10.dp),
        )
        request.decisionReason?.let { Text("Motivo: $it", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Medium) }
        request.blockedPath?.let { Text("Ruta: $it", style = MaterialTheme.typography.bodySmall) }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (request.defaultToNo) {
                PrimaryPill("Denegar", { onRespond(PermissionDecision.Deny, false) })
                SecondaryPill(if (confirming) "Confirmar: aprobar" else "Aprobar", {
                    if (confirming) onRespond(PermissionDecision.Allow, false) else confirming = true
                })
            } else {
                PrimaryPill("Aprobar", { onRespond(PermissionDecision.Allow, false) })
                SecondaryPill("Denegar", { onRespond(PermissionDecision.Deny, false) })
                if (request.canRemember) {
                    TextButton({ onRespond(PermissionDecision.Allow, true) }) { Text("Aprobar y no volver a preguntar", color = c.fg) }
                }
            }
        }
    }
}
