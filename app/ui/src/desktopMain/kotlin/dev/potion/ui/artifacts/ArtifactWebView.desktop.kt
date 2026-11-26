package dev.potion.ui.artifacts

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier

/** Compose Desktop no trae vista web: usa el visor del hub (fotogramas), como GPUI. */
@Composable
actual fun ArtifactWebView(url: String, modifier: Modifier, fallback: @Composable () -> Unit) = fallback()
