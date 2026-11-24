package dev.potion.ui.components

import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Snackbar
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion

/** Máximo de líneas de un aviso: lo que sobra se corta con "…" en vez de crecer sobre la pantalla. */
const val SNACKBAR_MAX_LINES = 2

/**
 * Los avisos de [ActionRunner], con los colores del tema (el de Material sale claro sobre el tema oscuro).
 * Se aparta de las barras del sistema: el Scaffold raíz no da insets ([PotionApp] los pinta cada pantalla),
 * y sin esto el aviso queda montado sobre la barra de gestos del móvil.
 */
@Composable
fun PotionSnackbarHost(state: SnackbarHostState) {
    SnackbarHost(state, Modifier.windowInsetsPadding(WindowInsets.safeDrawing)) { data ->
        Snackbar(
            Modifier.testTag("snackbar"),
            shape = RoundedCornerShape(14.dp),
            containerColor = Potion.colors.surface,
            contentColor = Potion.colors.fg,
        ) {
            Text(data.visuals.message, maxLines = SNACKBAR_MAX_LINES, overflow = TextOverflow.Ellipsis)
        }
    }
}
