package dev.potion.ui.app

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.width
import androidx.compose.ui.draw.clip
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/** Las secciones del pie del sidebar (prototipo: Tablero, Permisos, Evals, Skills y MCP, Ajustes). */
enum class NavItem(val label: String, val icon: ImageVector) {
    Board("Board", PotionIcons.Board),
    Permissions("Permissions", PotionIcons.Shield),
    Evals("Evals", PotionIcons.Flask),
    Skills("Skills & MCP", PotionIcons.Plug),
    Settings("Settings", PotionIcons.Settings),
}

/** Lo que se cuenta junto a cada sección: tarjetas por confirmar y permisos pendientes. */
data class NavBadges(val toConfirm: Int, val permissions: Int)

@Composable
fun SidebarNav(selected: NavItem?, badges: NavBadges, onSelect: (NavItem) -> Unit) {
    val c = Potion.colors
    Column(Modifier.padding(bottom = 8.dp)) {
        HorizontalDivider(color = c.border)
        Column(Modifier.padding(horizontal = 8.dp, vertical = 6.dp), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            NavItem.entries.forEach { item ->
                val badge = when (item) {
                    NavItem.Board -> badges.toConfirm.takeIf { it > 0 }?.let { "$it to confirm" to true }
                    NavItem.Permissions -> badges.permissions.takeIf { it > 0 }?.let { "$it" to false }
                    else -> null
                }
                NavRow(item, item == selected, badge) { onSelect(item) }
            }
        }
    }
}

@Composable
private fun NavRow(item: NavItem, selected: Boolean, badge: Pair<String, Boolean>?, onClick: () -> Unit) {
    val c = Potion.colors
    Row(
        Modifier.fillMaxWidth()
            .background(if (selected) c.surface3 else Color.Transparent, PotionShapes.sm)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(item.icon, null, Modifier.size(18.dp), tint = if (selected) c.fg else c.muted)
        Text(item.label, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
        badge?.let { (text, ok) ->
            Text(
                text, style = MaterialTheme.typography.labelSmall, color = if (ok) c.ok else c.warn,
                modifier = Modifier.background(if (ok) c.okBg else c.warnBg, PotionShapes.pill).padding(horizontal = 8.dp, vertical = 2.dp),
            )
        }
    }
}

/**
 * Portada del móvil: lo que te espera, en píldoras bajo las mascotas. Board siempre (con lo que hay
 * por confirmar); Permissions solo si alguien espera. Evals, Skills y el resto viven en Settings.
 */
@Composable
fun AttentionStrip(badges: NavBadges, onSelect: (NavItem) -> Unit, modifier: Modifier = Modifier) {
    Row(modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        AttentionPill(NavItem.Board, badges.toConfirm.takeIf { it > 0 }?.let { "$it to confirm" }, Tone.Ok, onSelect)
        if (badges.permissions > 0) AttentionPill(NavItem.Permissions, "${badges.permissions} waiting", Tone.Warn, onSelect)
    }
}

@Composable
private fun AttentionPill(item: NavItem, detail: String?, tone: Tone, onSelect: (NavItem) -> Unit) {
    val c = Potion.colors
    Row(
        Modifier.clip(PotionShapes.pill).background(c.surface2).clickable(role = Role.Button) { onSelect(item) }.padding(start = 12.dp, end = 6.dp, top = 6.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(item.icon, null, Modifier.size(16.dp), tint = c.fg)
        Text(item.label, style = MaterialTheme.typography.labelLarge, color = c.fg)
        if (detail != null) StatusPill(detail, tone) else Box(Modifier.width(6.dp))
    }
}
