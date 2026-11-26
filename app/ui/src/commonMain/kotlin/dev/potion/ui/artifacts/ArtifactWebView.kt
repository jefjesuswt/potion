package dev.potion.ui.artifacts

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier

/**
 * El artefacto en una vista web de la plataforma, abierta en su enlace firmado. Android: `WebView` (fluido y
 * sin pasar por los fotogramas del hub). Donde no hay vista web, pinta [fallback]: el visor del hub en vivo.
 */
@Composable
expect fun ArtifactWebView(url: String, modifier: Modifier, fallback: @Composable () -> Unit)
