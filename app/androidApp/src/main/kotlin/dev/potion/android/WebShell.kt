package dev.potion.android

import android.content.pm.ApplicationInfo
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.view.ViewGroup
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import dev.potion.android.bridge.BRIDGE_JS
import dev.potion.android.bridge.PotionBridge
import java.net.URL

/**
 * WebView de la UI web (docs/web-migration.md §1.4): inyecta el puente antes
 * de que la página lea `window.potionBridge`, abre los enlaces fuera del hub
 * y delega el selector de archivos en la Activity.
 */
internal class WebShell(
    activity: MainActivity,
    bridge: PotionBridge,
    private val overridesUrl: (String) -> Boolean,
    private val chooseFiles: (ValueCallback<Array<Uri>>) -> Unit,
) {
    val view: WebView = WebView(activity).apply {
        layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        setBackgroundColor(Color.WHITE)
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.allowContentAccess = true
        settings.allowFileAccess = false
        if (activity.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0) {
            WebView.setWebContentsDebuggingEnabled(true)
        }
        addJavascriptInterface(bridge, "PotionAndroid")
        webViewClient = object : WebViewClient() {
            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                view.evaluateJavascript(BRIDGE_JS, null)
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                overridesUrl(request.url.toString())

            /**
             * El puente tiene que existir antes del primer script de la web:
             * `evaluateJavascript` en `onPageStarted` llega tarde en una recarga
             * y la web perdería el token. Se inyecta un script same-origin
             * permitido por la CSP del hub.
             */
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val url = request.url.toString()
                if (url.endsWith(BRIDGE_PATH)) return script(BRIDGE_JS)
                if (!request.isForMainFrame || request.method != "GET") return null
                if (!url.startsWith("http://") && !url.startsWith("https://")) return null
                var csp: String? = null
                val html = runCatching {
                    URL(url).openConnection().apply {
                        // Red lenta: el puente debe existir antes de los scripts, así que
                        // esperamos la página en vez de devolverla sin inyectar a los 3 s.
                        connectTimeout = 30_000
                        readTimeout = 30_000
                    }.also { csp = (it as java.net.HttpURLConnection).getHeaderField("Content-Security-Policy") }
                        .getInputStream().bufferedReader().use { it.readText() }
                }.getOrNull() ?: return null
                val tag = "<script src=\"$BRIDGE_PATH\"></script>"
                val injected = if (html.contains("</head>")) html.replaceFirst("</head>", "$tag</head>") else tag + html
                return WebResourceResponse("text/html", "utf-8", injected.byteInputStream()).apply {
                    csp?.let { responseHeaders = mapOf("Content-Security-Policy" to it) }
                }
            }
        }
        webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                view: WebView,
                callback: ValueCallback<Array<Uri>>,
                params: FileChooserParams,
            ): Boolean {
                chooseFiles(callback)
                return true
            }
        }
    }

    fun load(url: String) = view.loadUrl(url)

    fun destroy() = view.destroy()

    private fun script(js: String) = WebResourceResponse("text/javascript", "utf-8", js.byteInputStream())

    private companion object {
        const val BRIDGE_PATH = "/potion-bridge.js"
    }
}
