package dev.potion.ui.app

import androidx.compose.runtime.Composable

/** Atrás del sistema (Android). En escritorio no hace nada: hay botón de volver en la cabecera. */
@Composable
expect fun BackHandlerCompat(onBack: () -> Unit)
