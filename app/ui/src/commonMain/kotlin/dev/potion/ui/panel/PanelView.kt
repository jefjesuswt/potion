package dev.potion.ui.panel

import androidx.compose.ui.graphics.vector.ImageVector
import dev.potion.ui.components.PotionIcons

/** Vistas del panel derecho (prototipo: iconos de la barra superior). */
enum class PanelView(val label: String, val icon: ImageVector) {
    Agent("Agent screen", PotionIcons.Monitor),
    Terminal("Terminal", PotionIcons.Terminal),
    Diff("Changes", PotionIcons.Diff),
    Environment("Environment", PotionIcons.Layers),
    Browser("Browser", PotionIcons.Globe),
}

/** Tocar el icono de la vista abierta la cierra; tocar otro cambia de vista. */
fun togglePanel(current: PanelView?, tapped: PanelView): PanelView? = if (current == tapped) null else tapped
