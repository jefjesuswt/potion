package dev.potion.ui.chat

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.PermissionDecision
import dev.potion.shared.protocol.PermissionRequest
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.components.GroupCard
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.mascot.MascotAction
import dev.potion.ui.mascot.MascotCue
import dev.potion.ui.mascot.MascotExpression
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import dev.potion.ui.theme.monoFamily

/**
 * Tarjeta de permiso: quién lo pide y qué ("Kai wants to use Bash"), el comando en mono y
 * Allow / Always / Deny. Con `defaultToNo` (comando destructivo) lo destacado es Deny
 * y aprobar pide un segundo toque: nunca se aprueba de un toque por accidente.
 */
@Composable
fun PermissionCard(
    request: PermissionRequest,
    onRespond: (PermissionDecision, remember: Boolean) -> Unit,
    modifier: Modifier = Modifier,
    persona: PersonaSummary? = null,
    /** Debajo del título: la sesión, y tocarla la abre (solo en Permissions). */
    subtitle: String? = null,
    onSubtitle: (() -> Unit)? = null,
) {
    val c = Potion.colors
    var confirming by remember(request.requestId) { mutableStateOf(false) }
    GroupCard(modifier.border(1.dp, c.warnFill.copy(alpha = 0.5f), PotionShapes.lg).semantics { liveRegion = LiveRegionMode.Polite }) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            val look = PersonaLooks.of(persona)
            PersonaMascot(
                look, MascotState.WaitingPermission, 36.dp,
                primary = look.primary,
                expression = MascotExpression.Surprised,
                cue = MascotCue(MascotAction.Jump, request.requestId.hashCode().toLong()),
            )
            Column(Modifier.weight(1f)) {
                Text("${persona?.name ?: "The agent"} wants to use ${request.displayName ?: request.toolName}", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                subtitle?.let {
                    Text(
                        it, style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis,
                        modifier = onSubtitle?.let { open -> Modifier.clickable(role = Role.Button, onClick = open) } ?: Modifier,
                    )
                }
            }
        }
        request.description?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }
        Text(
            request.inputSummary,
            style = MaterialTheme.typography.bodyMedium.copy(fontFamily = monoFamily()),
            modifier = Modifier.fillMaxWidth().background(c.bg, PotionShapes.sm).padding(horizontal = 12.dp, vertical = 10.dp),
        )
        request.decisionReason?.let { Text("Reason: $it", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Medium) }
        request.blockedPath?.let { Text("Path: $it", style = MaterialTheme.typography.bodySmall) }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            val b = Modifier.weight(1f).height(44.dp)
            if (request.defaultToNo) {
                PrimaryPill("Deny", { onRespond(PermissionDecision.Deny, false) }, b)
                SecondaryPill(if (confirming) "Confirm" else "Allow", {
                    if (confirming) onRespond(PermissionDecision.Allow, false) else confirming = true
                }, b)
            } else {
                PrimaryPill("Allow", { onRespond(PermissionDecision.Allow, false) }, b)
                if (request.canRemember) SecondaryPill("Always", { onRespond(PermissionDecision.Allow, true) }, b)
                SecondaryPill("Deny", { onRespond(PermissionDecision.Deny, false) }, b)
            }
        }
    }
}
