package dev.potion.android.bridge

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer

/**
 * Dictado on-device de Android (0051 §3): solo API 31+ con reconocimiento
 * local. Devuelve el texto final; el audio no sale del teléfono.
 */
internal fun startDictation(
    activity: Activity,
    lang: String?,
    onText: (String) -> Unit,
    onError: () -> Unit,
): SpeechRecognizer {
    val speech = SpeechRecognizer.createOnDeviceSpeechRecognizer(activity)
    speech.setRecognitionListener(object : RecognitionListener {
        override fun onResults(results: Bundle?) {
            val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
            if (text.isBlank()) onError() else onText(text)
            speech.destroy()
        }

        override fun onError(error: Int) {
            onError()
            speech.destroy()
        }

        override fun onReadyForSpeech(params: Bundle?) = Unit
        override fun onBeginningOfSpeech() = Unit
        override fun onRmsChanged(rmsdB: Float) = Unit
        override fun onBufferReceived(buffer: ByteArray?) = Unit
        override fun onEndOfSpeech() = Unit
        override fun onPartialResults(partialResults: Bundle?) = Unit
        override fun onEvent(eventType: Int, params: Bundle?) = Unit
    })
    speech.startListening(
        Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
            lang?.let { putExtra(RecognizerIntent.EXTRA_LANGUAGE, it) }
        },
    )
    return speech
}
