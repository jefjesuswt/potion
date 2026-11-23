package dev.potion.ui.environment

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.data.EnvironmentRepository
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/**
 * Chip para elegir dónde trabaja una sesión nueva, como el selector de carpeta de Claude:
 * sin entorno (solo chatear), una carpeta reciente, explorar las carpetas del equipo o clonar de GitHub.
 */
@Composable
fun EnvironmentPicker(
    value: Environment,
    recent: List<String>,
    environments: EnvironmentRepository,
    onChange: (Environment) -> Unit,
) {
    var menu by remember { mutableStateOf(false) }
    var browsing by remember { mutableStateOf(false) }
    var cloning by remember { mutableStateOf(false) }
    val c = Potion.colors

    Box {
        Row(
            Modifier.widthIn(max = 360.dp).background(c.surface2, PotionShapes.pill)
                .clickable(role = Role.Button, onClickLabel = "Elegir dónde trabajar") { menu = true }
                .padding(horizontal = 14.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            when (value) {
                Environment.None -> ChipContent(PotionIcons.Chat, "Sin entorno · solo chatear")
                is Environment.Folder -> ChipContent(PotionIcons.Folder, value.name)
            }
            Icon(PotionIcons.ChevronDown, null, Modifier.size(14.dp), tint = c.muted)
        }
        val pick: (EnvironmentOption) -> Unit = { option ->
            menu = false
            when (option) {
                EnvironmentOption.None -> onChange(Environment.None)
                is EnvironmentOption.Recent -> onChange(Environment.Folder(option.path))
                EnvironmentOption.Browse -> browsing = true
                EnvironmentOption.Clone -> cloning = true
            }
        }
        // En el móvil, una hoja inferior con opciones grandes; en escritorio, un menú.
        if (isCompactWindow()) {
            if (menu) EnvironmentSheet(recent, onPick = pick, onDismiss = { menu = false })
        } else {
            DropdownMenu(menu, { menu = false }) { EnvironmentMenuItems(recent, pick) }
        }
    }

    if (browsing) {
        FolderBrowserDialog(
            environments, "¿Dónde trabajamos?", "Usar esta carpeta",
            startPath = (value as? Environment.Folder)?.path,
            onPick = { browsing = false; onChange(Environment.Folder(it)) },
            onDismiss = { browsing = false },
        )
    }
    if (cloning) {
        GithubCloneDialog(environments, onCloned = { cloning = false; onChange(Environment.Folder(it)) }, onDismiss = { cloning = false })
    }
}

@Composable
private fun RowScope.ChipContent(icon: ImageVector, label: String) {
    Icon(icon, null, Modifier.size(16.dp), tint = Potion.colors.fg)
    Text(label, style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
}

@Composable
private fun EnvironmentMenuItems(recent: List<String>, onPick: (EnvironmentOption) -> Unit) {
    Item(PotionIcons.Chat, "Sin entorno", "Solo chatear; la sesión se guarda igual") { onPick(EnvironmentOption.None) }
    if (recent.isNotEmpty()) {
        HorizontalDivider()
        Text("Recientes", style = MaterialTheme.typography.labelSmall, modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp))
        recent.forEach { dir -> Item(PotionIcons.Folder, Environment.Folder(dir).name, dir) { onPick(EnvironmentOption.Recent(dir)) } }
    }
    HorizontalDivider()
    Item(PotionIcons.Folder, "Explorar carpetas…", "Navega por las carpetas del equipo del hub") { onPick(EnvironmentOption.Browse) }
    Item(PotionIcons.Repo, "Clonar de GitHub…", "Uno de los repos de tu cuenta") { onPick(EnvironmentOption.Clone) }
}

@Composable
private fun Item(icon: ImageVector, title: String, subtitle: String, onClick: () -> Unit) {
    DropdownMenuItem(
        leadingIcon = { Icon(icon, null, Modifier.size(18.dp)) },
        text = {
            androidx.compose.foundation.layout.Column(Modifier.padding(vertical = 6.dp)) {
                Text(title, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(subtitle, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        },
        onClick = onClick,
    )
}
