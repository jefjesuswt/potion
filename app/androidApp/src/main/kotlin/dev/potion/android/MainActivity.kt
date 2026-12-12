package dev.potion.android

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.speech.SpeechRecognizer
import android.webkit.ValueCallback
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.core.view.WindowCompat
import dev.potion.android.bridge.AttachmentRejectionException
import dev.potion.android.bridge.PotionBridge
import dev.potion.android.bridge.attachmentsJson
import dev.potion.android.bridge.startDictation
import dev.potion.android.bridge.uploadAttachments
import dev.potion.android.push.AndroidNotificationsAccess
import dev.potion.android.push.NotificationRelayService
import dev.potion.android.push.PushBridge
import dev.potion.android.push.PushNotifications
import dev.potion.android.push.rememberAndroidNotificationsAccess
import dev.potion.shared.DeepLinks
import dev.potion.shared.PotionGraph
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.client.HubEndpoint
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.shared.protocol.PushPayload
import dev.potion.shared.transport.httpBaseOf
import dev.potion.ui.app.PotionApp
import dev.potion.ui.settings.LocalNotificationsAccess
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

/**
 * MainActivity: la app nativa solo empareja y presta el puente; las pantallas
 * son la web servida por el hub en una WebView (docs/web-migration.md §1.4, 1.5).
 */
@OptIn(ExperimentalComposeUiApi::class)
class MainActivity : ComponentActivity() {
    internal val graph: PotionGraph get() = (application as PotionApplication).graph
    private var shell: WebShell? = null
    internal val web get() = shell?.view
    private var pendingRoute: String? = null
    private var endpointJob: Job? = null
    private var fileChooser: ValueCallback<Array<Uri>>? = null
    private var pendingPick: ((List<Uri>?) -> Unit)? = null
    private var pendingDictation: Pair<String, String?>? = null
    private var recognizer: SpeechRecognizer? = null
    internal var notifications: AndroidNotificationsAccess? = null
    internal val localNetworkPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) graph.hub.retryNow()
    }
    private val micPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val pending = pendingDictation ?: return@registerForActivityResult
        pendingDictation = null
        if (granted) beginDictation(pending.first, pending.second) else fail(pending.first, "voice_permission_denied")
    }
    private val pickFiles = registerForActivityResult(ActivityResultContracts.GetMultipleContents()) { uris ->
        val callback = pendingPick ?: return@registerForActivityResult
        pendingPick = null
        callback(uris)
    }
    private val chooseForWeb = registerForActivityResult(ActivityResultContracts.GetMultipleContents()) { uris ->
        fileChooser?.onReceiveValue(uris?.toTypedArray())
        fileChooser = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        pendingRoute = routeOf(intent)
        requestLocalNetworkIfNeeded()
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val view = web
                if (view != null && view.canGoBack()) view.goBack() else finish()
            }
        })
        val endpoint = graph.endpoint.value
        if (endpoint != null) {
            showWeb(endpoint)
        } else {
            showNativePairing()
            // Al terminar el emparejamiento nativo, la web toma el relevo sin recrear la app.
            endpointJob = graph.scope.launch(Dispatchers.Main) {
                graph.endpoint.collect { ep -> if (ep != null && web == null) showWeb(ep) }
            }
        }
    }

    private fun showWeb(endpoint: HubEndpoint) {
        shell?.destroy()
        val created = WebShell(this, PotionBridge(this, graph) { id, ok, payload -> complete(id, ok, payload) }, ::handleUrl) { callback ->
            fileChooser?.onReceiveValue(null)
            fileChooser = callback
            chooseForWeb.launch("*/*")
        }
        shell = created
        // El pairing nativo usa edge-to-edge; la web se pinta dentro de las barras.
        WindowCompat.setDecorFitsSystemWindows(window, true)
        setContentView(created.view)
        loadRoute(pendingRoute)
        pendingRoute = null
    }

    private fun loadRoute(route: String?) {
        val endpoint = graph.endpoint.value ?: return
        val path = route?.takeIf { it.startsWith("/") } ?: "/"
        web?.loadUrl(httpBaseOf(endpoint.url) + path)
    }

    private fun handleUrl(url: String): Boolean {
        DeepLinks.route(url)?.let { loadRoute(it); return true }
        val uri = Uri.parse(url)
        val hubHost = graph.endpoint.value?.let { Uri.parse(httpBaseOf(it.url)).authority }
        if ((uri.scheme == "http" || uri.scheme == "https") && uri.authority == hubHost) return false
        runCatching { startActivity(Intent(Intent.ACTION_VIEW, uri)) }
        return true
    }

    private fun routeOf(intent: Intent?): String? =
        DeepLinks.route(intent?.dataString) ?: intent?.getStringExtra(EXTRA_ROUTE)?.let { DeepLinks.route(it) }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val route = routeOf(intent) ?: return
        if (web == null) pendingRoute = route else loadRoute(route)
    }

    override fun onStart() {
        super.onStart()
        reconnectOnReturn()
    }

    override fun onResume() {
        super.onResume()
        web?.onResume()
        // La conexión que el usuario ve es la de la web: que corte su backoff al volver.
        // El evento también refresca Ajustes → Notifications al volver de los ajustes.
        refreshWebOnResume()
        notifications?.refresh()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == PushBridge.REQUEST_NOTIFICATIONS && grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
            NotificationRelayService.start(this)
            refreshWebOnResume()
        }
    }

    override fun onPause() {
        web?.onPause()
        super.onPause()
    }

    override fun onStop() {
        graph.hub.setForeground(false)
        super.onStop()
    }

    override fun onDestroy() {
        endpointJob?.cancel()
        recognizer?.destroy()
        shell?.destroy()
        super.onDestroy()
    }

    // --- Puente (docs/web-migration.md §1.4) ---

    fun bridgeToken(): String? = graph.endpoint.value?.token

    fun bridgeSetToken(token: String) = runOnUiThread {
        val endpoint = graph.endpoint.value?.copy(token = token) ?: endpointFromPage(token) ?: return@runOnUiThread
        graph.pair(endpoint)
    }

    fun bridgeClearToken() = runOnUiThread {
        graph.unpair()
        web?.reload()
    }

    fun bridgeSetPresence(foreground: Boolean) {
        graph.hub.setForeground(foreground)
        if (foreground) reconnectOnReturn()
    }

    fun bridgeOpenLink(url: String) = runOnUiThread {
        DeepLinks.route(url)?.let { loadRoute(it) }
    }

    fun bridgeOpenAppSettings() = runOnUiThread {
        val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        startActivity(intent)
    }

    fun bridgeNotify(payloadJson: String) {
        val payload = runCatching { ProtocolJson.decodeFromString(PushPayload.serializer(), payloadJson) }.getOrNull() ?: return
        PushNotifications.show(this, payload)
    }

    fun bridgeCancelNotification(tag: String) {
        PushNotifications.cancel(this, tag)
    }

    fun bridgePickFiles(requestId: String, paramsJson: String) = runOnUiThread {
        val params = runCatching { JSONObject(paramsJson) }.getOrNull() ?: return@runOnUiThread fail(requestId, "Invalid attachment target.")
        val sessionId = params.optString("sessionId").takeIf { it.isNotBlank() }
        val draftId = params.optString("draftId").takeIf { it.isNotBlank() }
        if ((sessionId == null) == (draftId == null)) return@runOnUiThread fail(requestId, "Provide exactly one of sessionId or draftId.")
        val existingCount = params.optInt("existingCount", 0)
        val existingBytes = params.optLong("existingBytes", 0)
        pendingPick = { uris ->
            if (uris.isNullOrEmpty()) complete(requestId, true, JSONObject().put("ids", JSONArray()).toString())
            else upload(requestId, uris, sessionId, draftId, existingCount, existingBytes)
        }
        pickFiles.launch("*/*")
    }

    fun bridgeDictate(requestId: String, paramsJson: String) {
        runOnUiThread {
            val lang = runCatching { JSONObject(paramsJson).optString("lang").takeIf { it.isNotBlank() } }.getOrNull()
            if (Build.VERSION.SDK_INT < 31 || !SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) {
                fail(requestId, "voice_unavailable")
                return@runOnUiThread
            }
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                pendingDictation = requestId to lang
                micPermission.launch(Manifest.permission.RECORD_AUDIO)
                return@runOnUiThread
            }
            beginDictation(requestId, lang)
        }
    }

    private fun beginDictation(requestId: String, lang: String?) {
        recognizer?.destroy()
        recognizer = startDictation(
            activity = this,
            lang = lang,
            onText = { text -> complete(requestId, true, JSONObject().put("text", text).put("source", "voice").toString()) },
            onError = { fail(requestId, "voice_unavailable") },
        )
    }

    private fun upload(requestId: String, uris: List<Uri>, sessionId: String?, draftId: String?, existingCount: Int, existingBytes: Long) {
        uploadAttachments(this, graph, uris, sessionId, draftId, existingCount, existingBytes) { result ->
            runOnUiThread {
                result.onSuccess { complete(requestId, true, attachmentsJson(it)) }
                    .onFailure { e ->
                        fail(requestId, if (e is AttachmentRejectionException) "${e.testid}|${e.text}" else e.message ?: "Upload failed")
                    }
            }
        }
    }

    private fun endpointFromPage(token: String): HubEndpoint? {
        val uri = web?.url?.let { Uri.parse(it) } ?: return null
        val authority = uri.authority ?: return null
        val scheme = if (uri.scheme == "https") "wss" else "ws"
        return HubEndpoint("$scheme://$authority/ws", token)
    }

    private fun complete(requestId: String, ok: Boolean, payload: String) {
        web?.post {
            val js = "window.__potionBridgeDone(${JSONObject.quote(requestId)}, $ok, ${JSONObject.quote(payload)});"
            web?.evaluateJavascript(js, null)
        }
    }

    private fun fail(requestId: String, message: String) = complete(requestId, false, message)

    companion object {
        const val EXTRA_ROUTE = "dev.potion.android.ROUTE"
        const val ACTIVITY = "dev.potion/.android.MainActivity"
    }
}
