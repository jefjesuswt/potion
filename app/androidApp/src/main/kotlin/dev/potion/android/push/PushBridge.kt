package dev.potion.android.push

import android.Manifest
import android.app.Activity
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.ActivityCompat
import dev.potion.shared.PotionGraph
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.push.PushDeviceFlags
import dev.potion.shared.push.notificationsRow
import dev.potion.shared.push.resolveNotificationsState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

/**
 * Puente de Ajustes → Notifications para la web (feature map de notificaciones,
 * estados A1–A7). Reutiliza el estado puro de `shared.push` y el servicio 0052.
 */
internal class PushBridge(
    private val activity: Activity,
    private val graph: PotionGraph,
    private val done: (String, Boolean, String) -> Unit,
) {
    fun status(requestId: String) {
        graph.scope.launch(Dispatchers.IO) {
            // Si no se puede leer el estado, no mentimos con «off»: hub_down deja reintentar.
            val json = runCatching { statusJson() }.getOrElse { JSONObject().put("row", "hub_down").toString() }
            withContext(Dispatchers.Main) { done(requestId, true, json) }
        }
    }

    private suspend fun statusJson(): String {
        val connection = graph.hub.connection.value
        // `push.status` null con hub conectado = hub anterior a la 0052.
        val detail = if (connection is ConnectionState.Connected) graph.push.status()?.detail else "minimal"
        val manager = activity.getSystemService(NotificationManager::class.java)
        val power = activity.getSystemService(PowerManager::class.java)
        val state = resolveNotificationsState(
            connection,
            detail,
            PushDeviceFlags(
                notificationsBlocked = manager?.areNotificationsEnabled() == false,
                paired = connection != null && connection !is ConnectionState.NotPaired,
                serviceOn = NotificationRelayService.isEnabled(activity),
                batteryUnrestricted = power?.isIgnoringBatteryOptimizations(activity.packageName) != false,
            ),
        )
        val row = when (notificationsRow(state)) {
            dev.potion.shared.push.NotificationsRow.Blocked -> "blocked"
            dev.potion.shared.push.NotificationsRow.Unpaired -> "unpaired"
            dev.potion.shared.push.NotificationsRow.OutdatedHub -> "outdated"
            dev.potion.shared.push.NotificationsRow.Off -> "off"
            dev.potion.shared.push.NotificationsRow.HubDown -> "hub_down"
            dev.potion.shared.push.NotificationsRow.Battery -> "battery"
            dev.potion.shared.push.NotificationsRow.On -> "on"
            dev.potion.shared.push.NotificationsRow.Desktop -> "desktop"
        }
        return JSONObject().put("row", row).toString()
    }

    fun enable() = activity.runOnUiThread {
        if (Build.VERSION.SDK_INT >= 33 &&
            activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            ActivityCompat.requestPermissions(activity, arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQUEST_NOTIFICATIONS)
        } else {
            NotificationRelayService.start(activity)
        }
    }

    fun disable() = activity.runOnUiThread { NotificationRelayService.stop(activity) }

    fun test() {
        graph.scope.launch { runCatching { graph.push.test() } }
    }

    fun retry() = graph.hub.retryNow()

    fun openSettings() = activity.runOnUiThread {
        val intent = if (Build.VERSION.SDK_INT >= 26) {
            Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName)
        } else {
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${activity.packageName}"))
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        activity.startActivity(intent)
    }

    fun allowBackground() = activity.runOnUiThread {
        val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${activity.packageName}"))
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        runCatching { activity.startActivity(intent) }
    }

    companion object {
        const val REQUEST_NOTIFICATIONS = 42
    }
}
