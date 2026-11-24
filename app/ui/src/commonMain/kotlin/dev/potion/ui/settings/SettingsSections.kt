package dev.potion.ui.settings

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import dev.potion.shared.protocol.USER_MAX
import dev.potion.ui.components.LabeledField
import dev.potion.ui.components.LocalActions
import dev.potion.ui.components.PrimaryPill
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.protocol.AGY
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
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.SettingValue
import dev.potion.ui.components.SoonTag
import dev.potion.ui.components.StatusTag
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/** Lo que el panel de ajustes sabe del hub. */
data class HubInfo(
    val url: String?,
    val connection: ConnectionState,
    val onSwitchHub: () -> Unit = {},
    val onPairDevice: (() -> Unit)? = null,
)

/**
 * El contenido de cada sección del panel de ajustes. Muestra lo que el hub usa hoy (SPEC §6); editarlo
 * desde la app aún no se puede: vive en `~/.potion/config.yaml` y en `persona.yaml`, y los controles
 * salen desactivados con una nota arriba.
 */
@Composable
fun SettingsSectionContent(
    section: SettingsSection,
    personas: List<PersonaSummary>,
    models: List<ModelOption>,
    hub: HubInfo,
    user: UserProfileAccess,
    onEditPersona: (PersonaSummary) -> Unit = {},
    onNewPersona: () -> Unit = {},
) {
    when (section) {
        SettingsSection.You -> UserProfileSection(user)
        SettingsSection.General -> GeneralSection()
        SettingsSection.Providers -> ProvidersSection(models.count { it.runtime == OPENCODE }, models.count { it.runtime == AGY })
        SettingsSection.Personas -> PersonaSettings(personas, models, onEditPersona, onNewPersona)
        SettingsSection.Sessions -> SessionsSection()
        SettingsSection.Skills -> SkillsSection()
        SettingsSection.Evals -> EvalsSection()
        SettingsSection.Notifications -> NotificationsSection()
        SettingsSection.Hub -> HubSection(hub)
    }
}

/** Leer y guardar USER.md en el hub. */
class UserProfileAccess(val load: suspend () -> String, val save: suspend (String) -> Unit)

/** USER.md: lo que todas las personas saben de ti. Lo editas tú aquí, o ellas con user_profile_write. */
@Composable
private fun UserProfileSection(user: UserProfileAccess) {
    val actions = LocalActions.current
    val loaded by produceState<String?>(null, user) { value = runCatching { user.load() }.getOrDefault("") }
    var text by remember(loaded) { mutableStateOf(loaded.orEmpty()) }
    PageSection("About you (USER.md)", "Every persona reads this: who you are, your preferences and habits. They add to it as they learn; the limit makes them keep only what matters.") {
        if (loaded == null) Text("Loading…", color = Potion.colors.muted)
        else {
            LabeledField("Profile", text, "I'm…, I prefer…, I usually…", lines = 6, max = USER_MAX) { text = it }
            PrimaryPill("Save", { actions.run { user.save(text) } }, enabled = text != loaded)
        }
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
        SettingRow("Theme", "Light, dark or the same as your system") { SettingChoices(listOf("System", "Light", "Dark"), "System") }
        SettingRow("Language", "The app is in English for now") { SettingSelect("English") }
    }
    PageSection("Coming soon") {
        SettingRow("Keyboard shortcuts") { SoonTag() }
    }
}

@Composable
private fun ProvidersSection(opencodeModels: Int, agyModels: Int) {
    ReadOnlyNote("each persona.yaml (runtime)")
    PageSection("Agent runtimes", "Who runs the agents. Each runtime has its own concurrency limit and model catalog.") {
        SettingRow("Claude", "Agent SDK · default runtime · uses your Claude subscription and its 5-hour quota") {
            StatusTag("Default", ok = true)
        }
        // El hub solo lista modelos de opencode y agy si los encontró al arrancar (en el PATH o en config.yaml).
        SettingRow(
            "OpenCode",
            "Own concurrency limit · separate quota · set runtime: opencode in a persona" +
                if (opencodeModels > 0) " · $opencodeModels models" else "",
        ) {
            StatusTag(if (opencodeModels > 0) "Available" else "Not found", ok = opencodeModels > 0)
        }
        SettingRow(
            "Gemini (agy)",
            "Antigravity CLI · own concurrency limit · set runtime: agy in a persona" +
                if (agyModels > 0) " · $agyModels models" else "",
        ) {
            StatusTag(if (agyModels > 0) "Available" else "Not found", ok = agyModels > 0)
        }
    }
}

@Composable
private fun SessionsSection() {
    ReadOnlyNote("~/.potion/config.yaml")
    PageSection("Limits", "Each runtime has its own concurrency limit so they don't block each other.") {
        SettingRow("Concurrent sessions per runtime", "Configure runtimeLimits in config.yaml; extras wait in their runtime's queue") {
            SettingSelect("Claude 2 · OpenCode 4 · agy 2")
        }
        SettingRow("Max turns per session", "Worker 60 · Verifier 25 · Coordinator 40. Stops loops before they eat quota.") { SettingSelect("By role") }
        SettingRow("Pause the queue at", "Share of the 5-hour window; asks you before starting more") { SettingSelect("70 %") }
        SettingRow("Free memory needed to start", "Shared across all runtimes; checked before each session") { SettingSelect("2 GB") }
    }
}

@Composable
private fun NotificationsSection() {
    ReadOnlyNote("~/.potion/config.yaml (push)")
    PageSection("Push") {
        SettingRow("Push with ntfy", "Approve or deny permissions from the notification") { SettingSwitch(false) }
        SettingRow("When a card needs your verdict") { SettingSwitch(false) }
        SettingRow("When the quota passes 70 %") { SettingSwitch(false) }
    }
}

@Composable
private fun HubSection(hub: HubInfo) {
    val connected = hub.connection is ConnectionState.Connected
    PageSection("This hub") {
        SettingRow("Address", hub.url ?: "Not paired") {
            StatusTag(if (connected) "Connected" else "Offline", ok = connected)
        }
        SettingRow("Pair another device", "QR code, WebSocket URL & 6-digit PIN") {
            SecondaryPill("Share QR", onClick = { hub.onPairDevice?.invoke() }, enabled = connected && hub.onPairDevice != null)
        }
        SettingRow("Switch hub", "Connect to a different hub URL or scan a QR") {
            SecondaryPill("Connect…", onClick = hub.onSwitchHub)
        }
    }
}
