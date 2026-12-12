package dev.potion.android

import android.content.pm.PackageManager
import android.os.Build
import dev.potion.shared.client.ConnectionState

/** Al volver: reconecta y refresca la pantalla de Ajustes → Notifications. */
internal fun MainActivity.refreshWebOnResume() {
    web?.evaluateJavascript(
        "window.__potionReconnect && window.__potionReconnect(); window.dispatchEvent(new Event('potion:resume'))",
        null,
    )
}

internal fun MainActivity.reconnectOnReturn() {
    graph.hub.setForeground(true)
    when (graph.hub.connection.value) {
        is ConnectionState.Disconnected, is ConnectionState.Connecting -> graph.hub.retryNow()
        else -> Unit
    }
}

internal fun MainActivity.requestLocalNetworkIfNeeded() {
    if (Build.VERSION.SDK_INT < 37) return
    val perm = "android.permission.ACCESS_LOCAL_NETWORK"
    if (checkSelfPermission(perm) != PackageManager.PERMISSION_GRANTED) localNetworkPermission.launch(perm)
}
