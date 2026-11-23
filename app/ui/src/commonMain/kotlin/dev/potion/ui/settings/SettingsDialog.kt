package dev.potion.ui.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.ScreenHeader
import dev.potion.ui.components.SearchBox
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/** Las secciones del panel de ajustes. [keywords] amplía la búsqueda de la navegación. */
enum class SettingsSection(val label: String, val icon: ImageVector, val keywords: String) {
    You("You", PotionIcons.User, "user profile preferences habits USER.md"),
    General("General", PotionIcons.Settings, "theme appearance language dark light"),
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
 * Panel de ajustes, como el de configuración de Claude: un diálogo grande con la navegación (y su
 * búsqueda) a la izquierda y la sección a la derecha. En una pantalla estrecha ocupa todo y la
 * navegación es la primera página.
 */
@Composable
fun SettingsDialog(start: SettingsSection, onDismiss: () -> Unit, section: @Composable ColumnScope.(SettingsSection) -> Unit) {
    var current by remember { mutableStateOf(start) }
    // Solo en estrecho: true = la lista de secciones, false = la sección abierta. Abrir Settings en el
    // móvil empieza por la lista (como los ajustes de Android), para que se vean Evals y Skills & MCP.
    var showNav by remember { mutableStateOf(start == SettingsSection.General) }
    var query by remember { mutableStateOf("") }
    val c = Potion.colors
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        BoxWithConstraints {
            val narrow = maxWidth < 680.dp
            val w = if (narrow) maxWidth else (maxWidth - 64.dp).coerceAtMost(960.dp)
            val h = if (narrow) maxHeight else (maxHeight - 64.dp).coerceAtMost(680.dp)
            Row(Modifier.width(w).height(h).clip(if (narrow) PotionShapes.xs else PotionShapes.xl).background(c.surface)) {
                val nav = @Composable { m: Modifier ->
                    Column(m.background(c.surface).padding(12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("Settings", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f).padding(start = 6.dp))
                            if (narrow) CloseButton(onDismiss)
                        }
                        SearchBox(query, { query = it }, "Search settings", Modifier.fillMaxWidth().padding(vertical = 8.dp))
                        filterSections(query).forEach { s ->
                            NavRow(s, selected = !narrow && s == current) { current = s; showNav = false }
                        }
                    }
                }
                if (!narrow) nav(Modifier.width(232.dp).fillMaxHeight())
                if (narrow && showNav) {
                    AllSettings(onDismiss, section)
                } else {
                    Column(Modifier.weight(1f).fillMaxHeight().background(c.bg)) {
                        Row(Modifier.fillMaxWidth().padding(start = 8.dp, end = 8.dp, top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                            if (narrow) IconButton({ showNav = true }) { Icon(PotionIcons.Back, "All settings", Modifier.size(20.dp)) }
                            Text(
                                current.label, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.weight(1f).padding(start = if (narrow) 0.dp else 20.dp, top = 12.dp, bottom = 4.dp),
                            )
                            CloseButton(onDismiss)
                        }
                        Box(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState())) {
                            Column(Modifier.fillMaxWidth().padding(start = 28.dp, end = 28.dp, top = 8.dp, bottom = 28.dp), verticalArrangement = Arrangement.spacedBy(28.dp)) {
                                section(current)
                            }
                        }
                    }
                }
            }
        }
    }
}

/**
 * Ajustes del móvil: una sola página con todas las secciones, una tras otra, en vez de una lista que
 * manda a otra pantalla. Las personas no salen: se editan manteniendo pulsada su mascota.
 */
@Composable
private fun AllSettings(onDismiss: () -> Unit, section: @Composable ColumnScope.(SettingsSection) -> Unit) {
    Column(Modifier.fillMaxSize().background(Potion.colors.bg)) {
        ScreenHeader("Settings", onDismiss)
        Column(
            Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            SettingsSection.entries.filter { it != SettingsSection.Personas }.forEach { section(it) }
        }
    }
}

@Composable
private fun CloseButton(onClick: () -> Unit) =
    IconButton(onClick) { Icon(PotionIcons.Close, "Close settings", Modifier.size(18.dp), tint = Potion.colors.muted) }

@Composable
private fun NavRow(s: SettingsSection, selected: Boolean, onClick: () -> Unit) {
    val c = Potion.colors
    Row(
        Modifier.fillMaxWidth().clip(PotionShapes.sm)
            .background(if (selected) c.surface3 else c.surface)
            .clickable(role = Role.Tab, onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(s.icon, null, Modifier.size(16.dp), tint = if (selected) c.fg else c.muted)
        Text(s.label, style = MaterialTheme.typography.bodyMedium, color = if (selected) c.fg else c.muted)
    }
}
