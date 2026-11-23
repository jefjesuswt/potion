package dev.potion.ui.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.protocol.CLAUDE
import dev.potion.shared.protocol.OPENCODE
import dev.potion.shared.protocol.ModelOption
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.chat.effortLabel
import dev.potion.ui.components.PageSection
import dev.potion.ui.components.SettingChoices
import dev.potion.ui.components.SettingRow
import dev.potion.ui.components.SettingSelect
import dev.potion.ui.components.SettingSwitch
import dev.potion.ui.components.SettingValue
import dev.potion.ui.components.SoonTag
import dev.potion.ui.components.StatusTag
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/** Lo que el panel de ajustes sabe del hub. */
data class HubInfo(val url: String?, val connection: ConnectionState)

/**
 * El contenido de cada sección del panel de ajustes. Muestra lo que el hub usa hoy (SPEC §6); editarlo
 * desde la app aún no se puede: vive en `~/.potion/config.yaml` y en `persona.yaml`, y los controles
 * salen desactivados con una nota arriba.
 */
@Composable
fun SettingsSectionContent(section: SettingsSection, personas: List<PersonaSummary>, models: List<ModelOption>, hub: HubInfo) {
    when (section) {
        SettingsSection.General -> GeneralSection()
        SettingsSection.Providers -> ProvidersSection(models.count { it.runtime == OPENCODE })
        SettingsSection.Models -> ModelsSection(models.filter { it.runtime == CLAUDE })
        SettingsSection.Personas -> PersonaSettings(personas, models)
        SettingsSection.Sessions -> SessionsSection()
        SettingsSection.Skills -> SkillsSection()
        SettingsSection.Evals -> EvalsSection()
        SettingsSection.Notifications -> NotificationsSection()
        SettingsSection.Hub -> HubSection(hub)
    }
}

/** Aviso de que la sección es de solo lectura y dónde se cambia hoy. */
@Composable
fun ReadOnlyNote(where: String) {
    val c = Potion.colors
    Text(
        "Editing from the app is coming soon. Today this lives in $where.",
        style = MaterialTheme.typography.bodySmall, color = c.info,
        modifier = Modifier.fillMaxWidth().background(c.infoBg, PotionShapes.sm).padding(horizontal = 12.dp, vertical = 8.dp),
    )
}

@Composable
private fun GeneralSection() {
    PageSection("Appearance") {
        SettingRow("Theme", "Light, dark or the same as your system", first = true) { SettingChoices(listOf("System", "Light", "Dark"), "System") }
        SettingRow("Language", "The app is in English for now") { SettingSelect("English") }
    }
    PageSection("Coming soon") {
        SettingRow("Keyboard shortcuts", first = true) { SoonTag() }
    }
}

@Composable
private fun ProvidersSection(opencodeModels: Int) {
    ReadOnlyNote("each persona.yaml (runtime)")
    PageSection("Agent runtimes", "Who runs the agents. Each persona picks one.") {
        SettingRow("Claude", "Agent SDK · default runtime · uses your Claude subscription and its 5-hour quota", first = true) {
            StatusTag("Default", ok = true)
        }
        // El hub solo lista modelos de opencode si lo encontró al arrancar (en el PATH o en config.yaml).
        SettingRow(
            "OpenCode",
            "Separate quota · doesn't count toward the Claude session limit · set runtime: opencode in a persona" +
                if (opencodeModels > 0) " · $opencodeModels models" else "",
        ) {
            StatusTag(if (opencodeModels > 0) "Available" else "Not found", ok = opencodeModels > 0)
        }
        SettingRow("Add a provider") { SoonTag() }
    }
}

@Composable
private fun ModelsSection(models: List<ModelOption>) {
    PageSection("Models", "What new Claude sessions can use (OpenCode's are in its personas' chat). Change a session's model and effort from the chat.") {
        if (models.isEmpty()) SettingRow("The hub hasn't sent its model list yet.", first = true)
        models.forEachIndexed { i, m ->
            SettingRow(m.displayName, if (m.efforts.isEmpty()) "No effort levels" else m.efforts.joinToString(" · ") { effortLabel(it) }, first = i == 0) {
                SettingValue(m.value)
            }
        }
    }
}

@Composable
private fun SessionsSection() {
    ReadOnlyNote("~/.potion/config.yaml")
    PageSection("Limits", "They protect your quota and this machine.") {
        SettingRow("Claude sessions at once", "Extra sessions wait in a queue", first = true) { SettingSelect("2 · max 4") }
        SettingRow("Max turns per session", "Worker 60 · Verifier 25 · Coordinator 40. Stops loops before they eat quota.") { SettingSelect("By role") }
        SettingRow("Pause the queue at", "Share of the 5-hour window; asks you before starting more") { SettingSelect("70 %") }
        SettingRow("Free memory needed to start", "Checked before each session") { SettingSelect("2 GB") }
    }
}

@Composable
private fun NotificationsSection() {
    ReadOnlyNote("~/.potion/config.yaml (push)")
    PageSection("Push") {
        SettingRow("Push with ntfy", "Approve or deny permissions from the notification", first = true) { SettingSwitch(false) }
        SettingRow("When a card needs your verdict") { SettingSwitch(false) }
        SettingRow("When the quota passes 70 %") { SettingSwitch(false) }
    }
}

@Composable
private fun HubSection(hub: HubInfo) {
    PageSection("This hub") {
        SettingRow("Address", hub.url ?: "Not paired", first = true) {
            StatusTag(if (hub.connection is ConnectionState.Connected) "Connected" else "Offline", ok = hub.connection is ConnectionState.Connected)
        }
        SettingRow("Pair another device", "QR from the hub") { SoonTag() }
    }
}
