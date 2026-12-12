package dev.potion.android.bridge

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.os.Build
import android.speech.SpeechRecognizer
import androidx.core.app.ActivityCompat
import org.json.JSONObject

/**
 * Dictado del puente (0051 §3, estados 11–14): permiso primero, luego
 * `dictate_start` al pulsar y `dictate_stop` al soltar. Si el reconocedor
 * termina antes de soltar, el resultado se guarda y se entrega en el stop.
 */
internal class DictationBridge(
    private val activity: Activity,
    private val done: (String, Boolean, String) -> Unit,
) {
    private var recognizer: SpeechRecognizer? = null
    private var stopId: String? = null
    private var pendingStart: Pair<String, String?>? = null
    /** Resultado llegado antes del stop: (ok, payload). */
    private var early: Pair<Boolean, String>? = null
    private var active = false

    fun start(requestId: String, paramsJson: String) = activity.runOnUiThread {
        val lang = runCatching { JSONObject(paramsJson).optString("lang").takeIf { it.isNotBlank() } }.getOrNull()
        early = null
        active = false
        stopId = null
        if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            pendingStart = requestId to lang
            ActivityCompat.requestPermissions(activity, arrayOf(Manifest.permission.RECORD_AUDIO), REQUEST_MIC)
            return@runOnUiThread
        }
        if (!available()) return@runOnUiThread done(requestId, false, "voice_unavailable")
        begin(requestId, lang)
    }

    fun stop(requestId: String) = activity.runOnUiThread {
        val pending = early
        if (pending != null) {
            early = null
            return@runOnUiThread done(requestId, pending.first, pending.second)
        }
        if (stopId != null) return@runOnUiThread done(requestId, false, "voice_unavailable")
        if (!active || recognizer == null) return@runOnUiThread done(requestId, false, "voice_unavailable")
        stopId = requestId
        recognizer?.stopListening()
    }

    fun onPermission(granted: Boolean) {
        val pending = pendingStart ?: return
        pendingStart = null
        if (!granted) return done(pending.first, false, "voice_permission_denied")
        if (!available()) return done(pending.first, false, "voice_unavailable")
        begin(pending.first, pending.second)
    }

    private fun available(): Boolean =
        Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(activity)

    private fun begin(startId: String, lang: String?) {
        recognizer?.destroy()
        stopId = null
        active = true
        recognizer = startDictation(
            activity = activity,
            lang = lang,
            onText = { text ->
                finish(true, JSONObject().put("text", text).put("source", "voice").toString())
            },
            onError = { finish(false, "voice_unavailable") },
        )
        done(startId, true, "{}")
    }

    private fun finish(ok: Boolean, payload: String) {
        recognizer?.destroy()
        recognizer = null
        active = false
        val stop = stopId
        if (stop != null) {
            stopId = null
            done(stop, ok, payload)
        } else {
            early = ok to payload
        }
    }

    fun destroy() {
        recognizer?.destroy()
        recognizer = null
        active = false
        early = null
        stopId = null
    }

    companion object {
        const val REQUEST_MIC = 43
    }
}
