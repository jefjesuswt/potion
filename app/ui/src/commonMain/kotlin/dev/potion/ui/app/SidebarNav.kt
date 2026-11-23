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
