package dev.potion.android.bridge

import android.webkit.JavascriptInterface
import dev.potion.android.MainActivity
import dev.potion.android.push.PushBridge
import dev.potion.shared.PotionGraph

/** `@JavascriptInterface` que la web ve como `PotionAndroid` (contrato §1.4). */
internal class PotionBridge(
    private val activity: MainActivity,
    graph: PotionGraph,
    private val dictation: DictationBridge,
    done: (String, Boolean, String) -> Unit,
) {
    private val push = PushBridge(activity, graph, done)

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
    fun openAppSettings() = activity.bridgeOpenAppSettings()

    @JavascriptInterface
    fun notify(payloadJson: String) = activity.bridgeNotify(payloadJson)

    @JavascriptInterface
    fun cancelNotification(tag: String) = activity.bridgeCancelNotification(tag)

    @JavascriptInterface
    fun pickFiles(requestId: String, paramsJson: String) = activity.bridgePickFiles(requestId, paramsJson)

    @JavascriptInterface
    fun dictateStart(requestId: String, paramsJson: String) = dictation.start(requestId, paramsJson)

    @JavascriptInterface
    fun dictateStop(requestId: String) = dictation.stop(requestId)

    @JavascriptInterface
    fun notificationsStatus(requestId: String) = push.status(requestId)

    @JavascriptInterface
    fun notificationsEnable() = push.enable()

    @JavascriptInterface
    fun notificationsDisable() = push.disable()

    @JavascriptInterface
    fun notificationsTest() = push.test()

    @JavascriptInterface
    fun notificationsRetry() = push.retry()

    @JavascriptInterface
    fun notificationsOpenSettings() = push.openSettings()

    @JavascriptInterface
    fun notificationsAllowBackground() = push.allowBackground()
}
