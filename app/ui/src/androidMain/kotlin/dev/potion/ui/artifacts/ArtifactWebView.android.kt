package dev.potion.ui.artifacts

import android.annotation.SuppressLint
import android.view.ViewGroup
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView

/**
 * WebView en el enlace firmado del hub. JavaScript sí (los artefactos son páginas con scripts); la CSP del hub
 * (`sandbox`, `connect-src 'none'`) es la que les impide hablar con el hub. Cambiar [url] la recarga.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
actual fun ArtifactWebView(url: String, modifier: Modifier, fallback: @Composable () -> Unit) {
    AndroidView(
        factory = { ctx ->
            WebView(ctx).apply {
                // Sin esto el WebView mide lo que su contenido y `100vh` sale corto.
                layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
                settings.javaScriptEnabled = true
                settings.allowFileAccess = false
                settings.allowContentAccess = false
                webViewClient = WebViewClient()
                tag = url
                loadUrl(url)
            }
        },
        update = { view -> if (view.tag != url) { view.tag = url; view.loadUrl(url) } },
        onRelease = { it.destroy() },
        modifier = modifier,
    )
}
