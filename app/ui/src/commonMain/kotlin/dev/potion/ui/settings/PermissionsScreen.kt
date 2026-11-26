package dev.potion.ui.settings

import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.PermissionDecision
import dev.potion.shared.protocol.PermissionRequest
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.QuestionSet
import dev.potion.ui.components.SecondaryPill
import androidx.compose.ui.platform.testTag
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
    /** Preguntas del agente pendientes: se responden en su chat (docs/features/clarify.md). */
    questions: List<QuestionSet> = emptyList(),
) {
    Page("Permissions", waitingLine(pending.size + questions.size), onBack) {
        if (pending.isEmpty()) Text("Nothing is waiting for your approval.", Modifier.padding(horizontal = 4.dp), style = MaterialTheme.typography.bodyMedium)
        pending.forEach { req ->
            val session = sessions.firstOrNull { it.id == req.sessionId }
            PermissionCard(
                req, onRespond = { d, r -> onRespond(req, d, r) }, persona = personas.firstOrNull { it.id == req.personaId },
                subtitle = session?.let { "${sessionLabel(it)} · open session" }, onSubtitle = session?.let { { onOpenSession(it.id) } },
            )
        }
        if (questions.isNotEmpty()) PageSection("Questions waiting") {
            questions.forEach { set ->
                val who = personas.firstOrNull { it.id == set.personaId }?.name ?: set.personaId
                SettingRow(set.title ?: "Questions for you", "$who · ${set.questions.count { it.decided == null }} questions") {
                    SecondaryPill("Answer", { onOpenSession(set.sessionId) }, Modifier.testTag("open_questions_${set.id}"))
                }
            }
        }
        PageSection("Default mode per persona", "New sessions start in this mode. You can change it per session from the chat.") {
            if (personas.isEmpty()) SettingRow("No personas yet", "Create one with + to configure default permission modes.")
            else personas.forEach { p ->
                SettingRow(p.name, roleLabel(p.role)) { SettingValue(modeLabel(p.permissionMode)) }
            }
        }
        PageSection("Remembered rules", "\"Always allow\" answers become rules the hub applies by itself.") {
            SettingRow("Review and revoke remembered rules") { SoonTag() }
        }
    }
}

fun waitingLine(n: Int): String = when (n) {
    0 -> "No agent is waiting for you"
    1 -> "1 agent is waiting for you"
    else -> "$n agents are waiting for you"
}
