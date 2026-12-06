package dev.potion.android.push

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import dev.potion.android.PotionApplication
import dev.potion.shared.data.PushEvent
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Servicio en primer plano de Potion (decisión 0052, opción a): mantiene el proceso
 * vivo para que el WebSocket del hub siga recibiendo avisos con la app cerrada.
 * Pinta la notificación local de cada `push.notify` y retira la de cada `push.cancel`.
 */
class NotificationRelayService : Service() {
    private val scope = CoroutineScope(SupervisorJob())

    override fun onCreate() {
        super.onCreate()
        PushNotifications.ensureChannels(this)
        val notification = PushNotifications.foregroundNotification(this)
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(
                PushNotifications.FOREGROUND_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING,
            )
        } else {
            startForeground(PushNotifications.FOREGROUND_ID, notification)
        }
        val graph = (application as PotionApplication).graph
        scope.launch {
            graph.push.events.collect { event ->
                when (event) {
                    is PushEvent.Notify -> PushNotifications.show(this@NotificationRelayService, event.payload)
                    is PushEvent.Cancel -> PushNotifications.cancel(this@NotificationRelayService, event.tag)
                }
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int = START_STICKY

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    companion object {
        fun start(ctx: Context) {
            PushPrefs(ctx).enabled = true
            val intent = Intent(ctx, NotificationRelayService::class.java)
            if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(intent)
            else ctx.startService(intent)
        }

        fun stop(ctx: Context) {
            PushPrefs(ctx).enabled = false
            ctx.stopService(Intent(ctx, NotificationRelayService::class.java))
            PushNotifications.cancelAll(ctx)
        }

        fun isEnabled(ctx: Context): Boolean = PushPrefs(ctx).enabled
    }
}
