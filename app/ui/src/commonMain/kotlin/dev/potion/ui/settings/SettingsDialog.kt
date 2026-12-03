package dev.potion.ui.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import dev.potion.ui.components.IconAction
import dev.potion.ui.components.ListRow
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.ScreenHeader
import dev.potion.ui.components.SearchBox
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/** Las secciones del panel de ajustes. [keywords] amplía la búsqueda de la navegación. */
enum class SettingsSection(val label: String, val icon: ImageVector, val keywords: String) {
    General("General", PotionIcons.Settings, "theme appearance language dark light motion animation accessibility"),
    Knowledge("Knowledge", PotionIcons.Brain, "user profile memory learnings reflect preferences habits USER.md MEMORY.md"),
    Providers("Providers", PotionIcons.Layers, "claude opencode runtime deepseek"),
    Personas("Personas", PotionIcons.Chat, "worker verifier coordinator reviewer mascot"),
    Sessions("Sessions", PotionIcons.Queue, "limits queue turns memory quota"),
    Skills("Skills & MCP", PotionIcons.Plug, "tools mcp server"),
    Evals("Evals", PotionIcons.Flask, "soul blind decisions"),
    Notifications("Notifications", PotionIcons.Bell, "push ntfy phone"),
    Hub("Hub", PotionIcons.Monitor, "address pair device connection"),
}

fun filterSections(query: String): List<SettingsSection> {
    val q = query.trim().lowercase()
    if (q.isEmpty()) return SettingsSection.entries
    return SettingsSection.entries.filter { q in it.label.lowercase() || q in it.keywords }
}

/**
 * Panel de ajustes en el área principal de escritorio (sin modal flotante): navegación con búsqueda a la
 * izquierda y la sección elegida a la derecha.
 */
@Composable
fun SettingsPane(
    start: SettingsSection,
    modifier: Modifier = Modifier,
    onClose: (() -> Unit)? = null,
    section: @Composable ColumnScope.(SettingsSection) -> Unit,
) {
    var current by remember(start) { mutableStateOf(start) }
    var query by remember { mutableStateOf("") }
    val c = Potion.colors
    Row(modifier.fillMaxSize().background(c.bg)) {
        Column(Modifier.width(232.dp).fillMaxHeight().background(c.surface).padding(12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text("Settings", style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(start = 6.dp, top = 4.dp, bottom = 4.dp))
            SearchBox(query, { query = it }, "Search settings", Modifier.fillMaxWidth().padding(vertical = 8.dp))
            filterSections(query).forEach { s -> NavRow(s, selected = s == current) { current = s } }
        }
        VerticalDivider(color = c.border)
        Column(Modifier.weight(1f).fillMaxHeight().background(c.bg)) {
            ScreenHeader(current.label, onBack = null) {
                onClose?.let { CloseButton(it) }
            }
            Box(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState())) {
                Column(Modifier.fillMaxWidth().padding(start = 24.dp, end = 24.dp, top = 4.dp, bottom = 28.dp), verticalArrangement = Arrangement.spacedBy(24.dp)) {
                    section(current)
                }
            }
        }
    }
}

/** Secciones que muestra la página única del móvil (las personas se editan desde su mascota). */
val mobileSettingsSections: List<SettingsSection> =
    SettingsSection.entries.filter { it != SettingsSection.Personas }

/**
 * Panel de ajustes en diálogo (móvil / estrecho): en pantallas estrechas ocupa toda la pantalla como una
 * sola página desplazable perezosa ([AllSettings]); en anchas envuelve [SettingsPane].
 */
@Composable
fun SettingsDialog(start: SettingsSection, onDismiss: () -> Unit, section: @Composable ColumnScope.(SettingsSection) -> Unit) {
    val c = Potion.colors
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        BoxWithConstraints {
            val narrow = maxWidth < 680.dp
            val w = if (narrow) maxWidth else (maxWidth - 64.dp).coerceAtMost(960.dp)
            val h = if (narrow) maxHeight else (maxHeight - 64.dp).coerceAtMost(680.dp)
            Box(Modifier.width(w).height(h).clip(if (narrow) PotionShapes.xs else PotionShapes.xl).background(c.surface)) {
                if (narrow) AllSettings(onDismiss) {
                    items(mobileSettingsSections, key = { it.name }) { s ->
                        Column(verticalArrangement = Arrangement.spacedBy(18.dp)) { section(s) }
                    }
                }
                else SettingsPane(start, onClose = onDismiss, section = section)
            }
        }
    }
}

/**
 * Ajustes del móvil: una sola página con [LazyColumn] para componer y medir solo las secciones visibles al
 * abrir. Las personas no salen: se editan manteniendo pulsada su mascota.
 */
@Composable
fun AllSettings(
    onBack: (() -> Unit)?,
    modifier: Modifier = Modifier,
    content: LazyListScope.() -> Unit,
) {
    Column(modifier.fillMaxSize().background(Potion.colors.bg)) {
        ScreenHeader("Settings", onBack)
        LazyColumn(
            Modifier.weight(1f).fillMaxWidth().testTag("mobile_settings_list"),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp),
            content = content,
        )
    }
}

@Composable
private fun CloseButton(onClick: () -> Unit) = IconAction(PotionIcons.Close, "Close settings", onClick, size = 44.dp)

@Composable
private fun NavRow(s: SettingsSection, selected: Boolean, onClick: () -> Unit) {
    val c = Potion.colors
    ListRow(
        s.label, onClick, Modifier.testTag("settings_nav_${s.name}"), selected = selected, role = Role.Tab, titleColor = if (selected) c.fg else c.muted,
        leading = { Icon(s.icon, null, Modifier.size(16.dp), tint = if (selected) c.fg else c.muted) },
    )
}
