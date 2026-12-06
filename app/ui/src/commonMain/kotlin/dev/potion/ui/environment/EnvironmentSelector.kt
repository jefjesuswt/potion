package dev.potion.ui.environment

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.potion.shared.EnvironmentFilter
import dev.potion.ui.components.ComposerMenu
import dev.potion.ui.components.MenuOption
import dev.potion.ui.components.PotionIcons

/** Selector de environment (portada y tablero): el elegido y, al tocarlo, el menú con las opciones. */
@Composable
fun EnvironmentSelector(selection: EnvironmentSelection, modifier: Modifier = Modifier) {
    var open by remember { mutableStateOf(false) }
    Box(modifier) {
        TextButton({ open = true }, Modifier.testTag("env_selector")) {
            Text(selection.selectedLabel, maxLines = 1)
            Icon(PotionIcons.ChevronDown, null, Modifier.padding(start = 4.dp).size(14.dp))
        }
        ComposerMenu(open, { open = false }) {
            selection.options.forEach { o ->
                val tag = when (o.filter) {
                    EnvironmentFilter.All -> "env_option_all"
                    EnvironmentFilter.None -> "env_option_none"
                    is EnvironmentFilter.Folder -> "env_option"
                }
                MenuOption(o.label, selected = o.filter == selection.selected, modifier = Modifier.testTag(tag)) {
                    open = false
                    selection.onSelect(o.filter)
                }
            }
        }
    }
}
