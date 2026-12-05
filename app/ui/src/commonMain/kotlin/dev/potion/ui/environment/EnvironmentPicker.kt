package dev.potion.ui.environment

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.potion.shared.data.EnvironmentRepository
import dev.potion.ui.components.MenuOption
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/**
 * Dónde trabaja una sesión nueva, como en la bienvenida de Claude Code: las opciones a la vista, en
 * tarjetas, sin menú. Arriba las carpetas recientes y "sin entorno" (la elegida, marcada); abajo,
 * explorar las carpetas del equipo o clonar de GitHub.
 */
@Composable
fun EnvironmentPicker(
    value: Environment,
    recent: List<String>,
    environments: EnvironmentRepository,
    onChange: (Environment) -> Unit,
) {
    var browsing by remember { mutableStateOf(false) }
    var cloning by remember { mutableStateOf(false) }
    // Una carpeta elegida al explorar aún no es reciente: va la primera para que se vea marcada.
    val folders = (listOfNotNull((value as? Environment.Folder)?.path) + recent).distinct()

    Column(Modifier.widthIn(max = 380.dp).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        PickerCard {
            folders.forEach { dir ->
                val folder = Environment.Folder(dir)
                MenuOption(folder.name, selected = value == folder, icon = PotionIcons.Folder) { onChange(folder) }
            }
            MenuOption("No environment", selected = value == Environment.None, description = "Just chat; the session is still saved", icon = PotionIcons.Chat) {
                onChange(Environment.None)
            }
        }
        PickerCard {
            MenuOption("Browse folders…", icon = PotionIcons.Folder) { browsing = true }
            if (environments.canClone) MenuOption("Clone from GitHub…", icon = PotionIcons.Repo) { cloning = true }
        }
    }

    if (browsing) {
        FolderBrowserDialog(
            environments, "Where do we work?", "Use this folder",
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
private fun PickerCard(content: @Composable ColumnScope.() -> Unit) {
    val c = Potion.colors
    Surface(Modifier.fillMaxWidth(), shape = PotionShapes.md, color = c.surface, border = BorderStroke(1.dp, c.border)) {
        Column(Modifier.padding(6.dp), content = content)
    }
}
