package dev.potion.ui.settings

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.PermissionDecision
import dev.potion.shared.protocol.PermissionRequest
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.chat.PermissionCard
import dev.potion.ui.chat.modeLabel
import dev.potion.ui.chat.sessionLabel
import dev.potion.ui.components.Page
import dev.potion.ui.components.PageSection
import dev.potion.ui.components.SettingRow
import dev.potion.ui.components.SettingValue
import dev.potion.ui.components.SoonTag
import dev.potion.ui.persona.roleLabel
import dev.potion.ui.theme.Potion

/**
 * Todos los permisos pendientes de todas las sesiones, en un sitio (prototipo: "Permisos" en el pie
 * del sidebar), y el modo de permisos con el que arranca cada persona.
 */
@Composable
fun PermissionsScreen(
    pending: List<PermissionRequest>,
    personas: List<PersonaSummary>,
    sessions: List<SessionSummary>,
    onRespond: (PermissionRequest, PermissionDecision, remember: Boolean) -> Unit,
    onOpenSession: (String) -> Unit,
    onBack: (() -> Unit)?,
) {
    Page("Permissions", "What your agents are waiting for, and how each persona starts", onBack) {
        PageSection("Waiting for you · ${pending.size}") {
            if (pending.isEmpty()) {
                Text("Nothing is waiting for your approval.", Modifier.padding(16.dp), style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted)
            }
            Column(Modifier.padding(if (pending.isEmpty()) 0.dp else 12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                pending.forEach { req ->
                    val session = sessions.firstOrNull { it.id == req.sessionId }
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        session?.let {
                            Text(
                                "In «${sessionLabel(it)}» · open session", style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted,
                                modifier = Modifier.padding(start = 4.dp).clickable(role = Role.Button) { onOpenSession(it.id) },
                            )
                        }
                        PermissionCard(req, onRespond = { d, r -> onRespond(req, d, r) }, personaName = personas.firstOrNull { it.id == req.personaId }?.name)
                    }
                }
            }
        }
        PageSection("Default mode per persona", "New sessions start in this mode. You can change it per session from the chat.") {
            personas.forEachIndexed { i, p ->
                SettingRow(p.name, roleLabel(p.role), first = i == 0) { SettingValue(modeLabel(p.permissionMode)) }
            }
        }
        PageSection("Remembered rules", "\"Always allow\" answers become rules the hub applies by itself.") {
            SettingRow("Review and revoke remembered rules", first = true) { SoonTag() }
        }
    }
}
