package dev.potion.android.push

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

/** Tras reiniciar, el servicio vuelve solo si las notificaciones estaban activadas (0052 §4). */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
        if (!PushPrefs(context).enabled) return
        val service = Intent(context, NotificationRelayService::class.java)
        if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(service)
        else context.startService(service)
    }
}
