package dev.potion.android.bridge

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.os.Build
import android.speech.SpeechRecognizer
import androidx.core.app.ActivityCompat
import org.json.JSONObject

/**
 * Dictado del puente (0051 §3, estados 12–14): `dictate_start` al pulsar y
 * `dictate_stop` al soltar. El audio se queda en el dispositivo.
 */
internal class DictationBridge(
    private val activity: Activity,
    private val done: (String, Boolean, String) -> Unit,
) {
    private var recognizer: SpeechRecognizer? = null
    private var stopId: String? = null
    private var pendingStart: Pair<String, String?>? = null

    fun start(requestId: String, paramsJson: String) = activity.runOnUiThread {
        val lang = runCatching { JSONObject(paramsJson).optString("lang").takeIf { it.isNotBlank() } }.getOrNull()
        if (Build.VERSION.SDK_INT < 31 || !SpeechRecognizer.isOnDeviceRecognitionAvailable(activity)) {
            done(requestId, false, "voice_unavailable")
            return@runOnUiThread
        }
        if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            pendingStart = requestId to lang
            ActivityCompat.requestPermissions(activity, arrayOf(Manifest.permission.RECORD_AUDIO), REQUEST_MIC)
            return@runOnUiThread
        }
        begin(requestId, lang)
    }

    fun stop(requestId: String) = activity.runOnUiThread {
        if (recognizer == null) return@runOnUiThread done(requestId, false, "voice_unavailable")
        stopId = requestId
        recognizer?.stopListening()
    }

    fun onPermission(granted: Boolean) {
        val pending = pendingStart ?: return
        pendingStart = null
        if (granted) begin(pending.first, pending.second) else done(pending.first, false, "voice_permission_denied")
    }

    private fun begin(startId: String, lang: String?) {
        recognizer?.destroy()
        stopId = null
        recognizer = startDictation(
            activity = activity,
            lang = lang,
            onText = { text ->
                val stop = stopId
                stopId = null
                if (stop != null) {
                    done(stop, true, JSONObject().put("text", text).put("source", "voice").toString())
                }
            },
            onError = {
                val stop = stopId
                stopId = null
                if (stop != null) done(stop, false, "voice_unavailable")
            },
        )
        // El estado 12 empieza aquí; la web pinta «Recording…» hasta soltar.
        done(startId, true, "{}")
    }

    fun destroy() {
        recognizer?.destroy()
        recognizer = null
    }

    companion object {
        const val REQUEST_MIC = 43
    }
}
