package dev.potion.ui.mascot

import androidx.compose.runtime.Composable

/** True cuando el sistema pide reducir animaciones (p. ej. Android `ANIMATOR_DURATION_SCALE == 0`). */
@Composable
expect fun rememberSystemReducedMotion(): Boolean
