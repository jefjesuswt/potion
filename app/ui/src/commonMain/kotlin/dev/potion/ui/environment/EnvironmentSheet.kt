package dev.potion.ui.environment

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.theme.Potion

/** Las opciones del selector de entorno, comunes al menú (escritorio) y a la hoja (móvil). */
sealed interface EnvironmentOption {
    data object None : EnvironmentOption
    data class Recent(val path: String) : EnvironmentOption
    data object Browse : EnvironmentOption
    data object Clone : EnvironmentOption
}

/** Ventana estrecha (móvil): menos de 600 dp de ancho. */
@Composable
fun isCompactWindow(): Boolean {
    val width = LocalWindowInfo.current.containerSize.width
    return with(LocalDensity.current) { width.toDp() } < 600.dp
}

/** Hoja inferior del selector de entorno en el móvil: filas grandes, fáciles de tocar. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EnvironmentSheet(recent: List<String>, onPick: (EnvironmentOption) -> Unit, onDismiss: () -> Unit) {
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = Potion.colors.surface) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(bottom = 12.dp)) {
            Text("¿Dónde trabajamos?", style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp))
            SheetRow(PotionIcons.Chat, "Sin entorno", "Solo chatear; la sesión se guarda igual") { onPick(EnvironmentOption.None) }
            if (recent.isNotEmpty()) {
                HorizontalDivider(Modifier.padding(vertical = 4.dp), color = Potion.colors.border)
                Text("Recientes", style = MaterialTheme.typography.labelSmall, modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp))
                recent.forEach { dir -> SheetRow(PotionIcons.Folder, Environment.Folder(dir).name, dir) { onPick(EnvironmentOption.Recent(dir)) } }
            }
            HorizontalDivider(Modifier.padding(vertical = 4.dp), color = Potion.colors.border)
            SheetRow(PotionIcons.Folder, "Explorar carpetas…", "Navega por las carpetas del equipo del hub") { onPick(EnvironmentOption.Browse) }
            SheetRow(PotionIcons.Repo, "Clonar de GitHub…", "Uno de los repos de tu cuenta") { onPick(EnvironmentOption.Clone) }
        }
    }
}

@Composable
private fun SheetRow(icon: ImageVector, title: String, subtitle: String, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).padding(horizontal = 20.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Icon(icon, null, Modifier.size(22.dp), tint = Potion.colors.fg)
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(subtitle, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}
