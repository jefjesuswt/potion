package dev.potion.ui.app

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import dev.potion.ui.components.ListRow
import dev.potion.ui.components.PillSize
import dev.potion.ui.components.SegmentChip
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.Box
import androidx.compose.ui.draw.clip
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.theme.Potion
import androidx.compose.ui.draw.shadow
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription

/** Las secciones del pie del sidebar (prototipo: Tablero, Sesiones, Permisos, Evals, Skills y MCP, Ajustes). */
enum class NavItem(val label: String, val icon: ImageVector) {
    Board("Board", PotionIcons.Board),
    Sessions("Sessions", PotionIcons.Terminal),
    Permissions("Permissions", PotionIcons.Shield),
    Routines("Routines", PotionIcons.Clock),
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
    val tag = if (item == NavItem.Sessions) Modifier.testTag("loose_sessions_nav") else Modifier
    ListRow(
        item.label, onClick, modifier = tag, selected = selected, titleColor = if (selected) c.fg else c.muted,
        leading = { Icon(item.icon, null, Modifier.size(18.dp), tint = if (selected) c.fg else c.muted) },
        trailing = if (badge == null) null else { { StatusPill(badge.first, if (badge.second) Tone.Ok else Tone.Warn) } },
    )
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
        if (toConfirm > 0) StatusPill(
            "$toConfirm", Tone.Ok, Modifier.align(Alignment.TopEnd).semantics { contentDescription = "$toConfirm to confirm" }, size = PillSize.Small,
        )
    }
}

@Composable
private fun AttentionPill(item: NavItem, detail: String?, tone: Tone, onSelect: (NavItem) -> Unit) {
    SegmentChip(
        item.label, selected = false, role = Role.Button,
        leading = { Icon(item.icon, null, Modifier.size(16.dp), tint = Potion.colors.fg) },
        trailing = if (detail == null) null else { { StatusPill(detail, tone) } },
    ) { onSelect(item) }
}
