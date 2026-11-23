package dev.potion.ui.app

import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.theme.Potion

/**
 * Navegación del móvil (prototipo: `.bnav` en mobile-inicio): Chats, Board, Permissions y Settings
 * abajo, como en Android, en vez del pie del sidebar. Evals y Skills & MCP están dentro de Settings.
 * [selected] null = Chats.
 */
@Composable
fun BottomNav(selected: NavItem?, badges: NavBadges, onChats: () -> Unit, onSelect: (NavItem) -> Unit) {
    val c = Potion.colors
    val colors = NavigationBarItemDefaults.colors(
        selectedIconColor = c.fg, selectedTextColor = c.fg, indicatorColor = c.surface3,
        unselectedIconColor = c.muted, unselectedTextColor = c.muted,
    )
    @Composable
    fun RowScope.Item(label: String, icon: ImageVector, isSelected: Boolean, count: Int, onClick: () -> Unit) = NavigationBarItem(
        selected = isSelected, onClick = onClick, colors = colors,
        label = { Text(label) },
        icon = {
            BadgedBox(badge = { if (count > 0) Badge(containerColor = c.warnFill, contentColor = Color(0xFF2A2210)) { Text("$count") } }) {
                Icon(icon, null, Modifier.size(20.dp))
            }
        },
    )
    NavigationBar(containerColor = c.bg, tonalElevation = 0.dp) {
        Item("Chats", PotionIcons.Chat, selected == null, 0, onChats)
        Item(NavItem.Board.label, NavItem.Board.icon, selected == NavItem.Board, badges.toConfirm) { onSelect(NavItem.Board) }
        Item(NavItem.Permissions.label, NavItem.Permissions.icon, selected == NavItem.Permissions, badges.permissions) { onSelect(NavItem.Permissions) }
        Item(NavItem.Settings.label, NavItem.Settings.icon, false, 0) { onSelect(NavItem.Settings) }
    }
}
