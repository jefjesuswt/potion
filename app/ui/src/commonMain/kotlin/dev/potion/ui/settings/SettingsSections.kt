package dev.potion.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.potion.shared.PlayfulMode
import dev.potion.shared.ThemeMode
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.protocol.AGY
import dev.potion.shared.protocol.ModelOption
import dev.potion.shared.protocol.OPENCODE
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.components.Banner
import dev.potion.ui.components.HintTooltip
import dev.potion.ui.components.PageSection
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.SettingChoices
import dev.potion.ui.components.SettingRow
import dev.potion.ui.components.SettingSelect
import dev.potion.ui.components.SettingSwitch
import dev.potion.ui.components.SoonTag
import dev.potion.ui.components.StatusTag
import dev.potion.ui.components.Tone
import dev.potion.ui.theme.Potion

/** Lo que el panel de ajustes sabe del hub. */
data class HubInfo(
    val url: String?,
    val connection: ConnectionState,
    val onSwitchHub: () -> Unit = {},
    val onPairDevice: (() -> Unit)? = null,
    val search: SearchServiceAccess? = null,
    val nodes: NodesAccess? = null,
    val update: UpdateAccess? = null,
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
    knowledge: KnowledgeAccess,
    theme: ThemeMode = ThemeMode.System,
    onSetTheme: (ThemeMode) -> Unit = {},
    onEditPersona: (PersonaSummary) -> Unit = {},
    onNewPersona: () -> Unit = {},
    reduceMotion: Boolean = false,
    onSetReduceMotion: (Boolean) -> Unit = {},
    playful: PlayfulMode = PlayfulMode.Subtle,
    onSetPlayful: (PlayfulMode) -> Unit = {},
) {
    when (section) {
        SettingsSection.General -> GeneralSection(theme, onSetTheme, reduceMotion, onSetReduceMotion, playful, onSetPlayful)
        SettingsSection.Knowledge -> KnowledgeSection(personas, knowledge)
        SettingsSection.Providers -> ProvidersSection(models.count { it.runtime == OPENCODE }, models.count { it.runtime == AGY })
        SettingsSection.Personas -> PersonaSettings(personas, models, onEditPersona, onNewPersona)
        SettingsSection.Sessions -> SessionsSection()
        SettingsSection.Skills -> SkillsSection()
        SettingsSection.Evals -> EvalsSection()
        SettingsSection.Notifications -> NotificationsSection()
        SettingsSection.Hub -> HubSection(hub)
    }
}

/** Emite las secciones del móvil en un [LazyColumn], dividiendo Knowledge en sus bloques para abrir sin tirones. */
fun LazyListScope.mobileSettingsItems(
    personas: List<PersonaSummary>,
    models: List<ModelOption>,
    hub: HubInfo,
    knowledge: KnowledgeAccess,
    knowledgeState: KnowledgeSectionState,
    theme: ThemeMode = ThemeMode.System,
    onSetTheme: (ThemeMode) -> Unit = {},
    reduceMotion: Boolean = false,
    onSetReduceMotion: (Boolean) -> Unit = {},
    playful: PlayfulMode = PlayfulMode.Subtle,
    onSetPlayful: (PlayfulMode) -> Unit = {},
) {
    mobileSettingsSections.forEach { section ->
        if (section == SettingsSection.Knowledge) {
            knowledgeSectionItems(personas, knowledge, knowledgeState)
        } else {
            item(key = section.name) {
                Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
                    SettingsSectionContent(
                        section, personas, models, hub, knowledge, theme, onSetTheme,
                        reduceMotion = reduceMotion, onSetReduceMotion = onSetReduceMotion,
                        playful = playful, onSetPlayful = onSetPlayful,
                    )
                }
            }
        }
    }
}

/** Aviso de que la sección es de solo lectura y dónde se cambia hoy. */
@Composable
fun ReadOnlyNote(where: String) {
    Banner(Tone.Info, text = "Editing from the app is coming soon. Today this lives in $where.", compact = true)
}

@Composable
private fun GeneralSection(
    theme: ThemeMode,
    onSetTheme: (ThemeMode) -> Unit,
    reduceMotion: Boolean,
    onSetReduceMotion: (Boolean) -> Unit,
    playful: PlayfulMode,
    onSetPlayful: (PlayfulMode) -> Unit,
) {
    PageSection("Appearance") {
        SettingRow("Theme", "Light, dark or the same as your system") {
            SettingChoices(
                options = ThemeMode.entries.map { it.label },
                selected = theme.label,
                onSelect = { label -> ThemeMode.entries.firstOrNull { it.label == label }?.let(onSetTheme) },
                tagPrefix = "theme_choice",
            )
        }
        SettingRow("Reduce motion", "Softer breathing, no bounces or idle gestures") {
            SettingSwitch(
                checked = reduceMotion,
                onCheckedChange = onSetReduceMotion,
                modifier = Modifier.testTag("reduce_motion_toggle"),
            )
        }
        SettingRow("Playful mode", "How the mascots react when something gets done") {
            SettingChoices(
                options = PlayfulMode.entries.map { it.label },
                selected = playful.label,
                onSelect = { label -> PlayfulMode.entries.firstOrNull { it.label == label }?.let(onSetPlayful) },
                tagPrefix = "settings_playful_mode",
                modifier = Modifier.testTag("settings_playful_mode"),
            )
        }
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

/** Versión visible del hub en Ajustes → Hub (docs/features/servicios-locales.md). */
fun hubVersionLabel(connection: ConnectionState.Connected): String =
    connection.potionVersion?.takeIf { it.isNotBlank() }?.let { "Potion $it" } ?: "v${connection.hubVersion}"

@Composable
private fun HubSection(hub: HubInfo) {
    val conn = hub.connection as? ConnectionState.Connected
    val connected = conn != null
    PageSection("This hub") {
        SettingRow("Address", hub.url ?: "Not paired") {
            StatusTag(if (connected) "Connected" else "Offline", ok = connected)
        }
        if (conn != null && hub.update != null) {
            UpdateRow(hub.update)
        } else if (conn != null) {
            val version = hubVersionLabel(conn)
            val protocol = conn.potionVersion?.takeIf { it.isNotBlank() }?.let { "Protocol v${conn.hubVersion}" }
            SettingRow("Version", protocol) {
                HintTooltip(text = protocol ?: version, tipTag = "service_hub_meta_tip", modifier = Modifier.testTag("service_hub_meta")) {
                    Text(
                        version,
                        style = MaterialTheme.typography.bodyMedium,
                        color = Potion.colors.muted,
                    )
                }
            }
        }
        hub.search?.let { SearchServiceRow(it, connected) }
        SettingRow("Pair another device", "QR code, WebSocket URL & 6-digit PIN") {
            SecondaryPill("Share QR", onClick = { hub.onPairDevice?.invoke() }, enabled = connected && hub.onPairDevice != null)
        }
        SettingRow("Switch hub", "Connect to a different hub URL or scan a QR") {
            SecondaryPill("Connect…", onClick = hub.onSwitchHub)
        }
    }
    hub.nodes?.let { NodesSection(it, hub.url, connected) }
}
