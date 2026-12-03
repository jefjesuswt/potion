package dev.potion.ui.components

import androidx.compose.runtime.Composable
import dev.potion.shared.protocol.ModelOption

/**
 * Las opciones de un menú de modelos (dentro de un [ComposerMenu]): una [MenuOption] por modelo con su nombre
 * visible, marcada la que es [selected]. Con [showId] cada opción lleva debajo su ID. Cada selector pone su
 * disparador y decide qué hacer en [onPick].
 */
@Composable
fun ModelMenuOptions(models: List<ModelOption>, selected: String, showId: Boolean = false, onPick: (ModelOption) -> Unit) {
    models.forEach { m ->
        MenuOption(m.displayName, selected = m.value == selected, description = if (showId) m.value else null) { onPick(m) }
    }
}
