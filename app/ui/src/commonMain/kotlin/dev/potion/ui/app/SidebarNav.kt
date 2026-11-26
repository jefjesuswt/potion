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
import androidx.compose.ui.draw.shadow
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription

/** Las secciones del pie del sidebar (prototipo: Tablero, Permisos, Evals, Skills y MCP, Ajustes). */
enum class NavItem(val label: String, val icon: ImageVector) {
    Board("Board", PotionIcons.Board),
    Permissions("Permissions", PotionIcons.Shield),
    Artifacts("Artifacts", PotionIcons.File),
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
                    NavItem.Permissions -> badges.permissions.takeIf { it > 0 }?.let { "$it waiting" to false }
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
            .clip(PotionShapes.sm)
            .background(if (selected) c.surface3 else Color.Transparent, PotionShapes.sm)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(item.icon, null, Modifier.size(18.dp), tint = if (selected) c.fg else c.muted)
        Text(item.label, style = MaterialTheme.typography.bodyMedium, color = if (selected) c.fg else c.muted, modifier = Modifier.weight(1f))
        badge?.let { (text, ok) -> StatusPill(text, if (ok) Tone.Ok else Tone.Warn) }
    }
}

/**
 * Portada del móvil: lo que te espera, en píldoras bajo las mascotas. Permissions solo si alguien espera
 * (el Board tiene su botón propio abajo a la derecha, [BoardFab]). Evals, Skills y el resto viven en Settings.
 */
@Composable
fun AttentionStrip(badges: NavBadges, onSelect: (NavItem) -> Unit, modifier: Modifier = Modifier) {
    Row(modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        if (badges.permissions > 0) AttentionPill(NavItem.Permissions, "${badges.permissions} waiting", Tone.Warn, onSelect)
    }
}

/** El Board en el móvil: botón redondo grande, solo el icono, con cuántas tarjetas esperan tu confirmación. */
@Composable
fun BoardFab(toConfirm: Int, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val c = Potion.colors
    Box(modifier) {
        Box(
            Modifier.size(56.dp).shadow(6.dp, CircleShape).clip(CircleShape).background(c.primary)
                .clickable(role = Role.Button, onClickLabel = "Open board") { onClick() }.testTag("board_fab"),
            contentAlignment = Alignment.Center,
        ) { Icon(NavItem.Board.icon, "Board", Modifier.size(24.dp), tint = c.onPrimary) }
        if (toConfirm > 0) Text(
            "$toConfirm", Modifier.align(Alignment.TopEnd).clip(CircleShape).background(c.ok).padding(horizontal = 6.dp, vertical = 1.dp)
                .semantics { contentDescription = "$toConfirm to confirm" },
            style = MaterialTheme.typography.labelSmall, color = c.bg,
        )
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
