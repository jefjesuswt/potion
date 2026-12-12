package dev.potion.android.bridge

import android.webkit.JavascriptInterface
import dev.potion.android.MainActivity

/** `@JavascriptInterface` que la web ve como `PotionAndroid` (contrato §1.4). */
internal class PotionBridge(private val activity: MainActivity) {
    @JavascriptInterface
    fun getToken(): String? = activity.bridgeToken()

    @JavascriptInterface
    fun setToken(token: String) = activity.bridgeSetToken(token)

    @JavascriptInterface
    fun clearToken() = activity.bridgeClearToken()

    @JavascriptInterface
    fun setPresence(foreground: Boolean) = activity.bridgeSetPresence(foreground)

    @JavascriptInterface
    fun openLink(url: String) = activity.bridgeOpenLink(url)

    @JavascriptInterface
    fun notify(payloadJson: String) = activity.bridgeNotify(payloadJson)

    @JavascriptInterface
    fun cancelNotification(tag: String) = activity.bridgeCancelNotification(tag)

    @JavascriptInterface
    fun pickFiles(requestId: String, paramsJson: String) = activity.bridgePickFiles(requestId, paramsJson)

    @JavascriptInterface
    fun dictate(requestId: String, paramsJson: String) = activity.bridgeDictate(requestId, paramsJson)
}
