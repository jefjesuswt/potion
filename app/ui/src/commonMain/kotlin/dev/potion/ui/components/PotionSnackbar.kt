package dev.potion.ui.components

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Snackbar
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.ui.playful.Reactions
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

/**
 * Los avisos de abajo: el snackbar centrado y, encima en la esquina, la reacción del modo lúdico
 * (`docs/features/ludico.md`). El snackbar ya reserva la barra de gestos, así que el chip solo se aparta a los lados.
 */
@Composable
fun PotionNoticesHost(snackbar: SnackbarHostState, reactions: Reactions) {
    Column(Modifier.fillMaxWidth()) {
        ReactionHost(
            reactions,
            Modifier.align(Alignment.End)
                .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal))
                .padding(horizontal = 12.dp, vertical = 6.dp),
        )
        Box(Modifier.align(Alignment.CenterHorizontally)) { PotionSnackbarHost(snackbar) }
    }
}
