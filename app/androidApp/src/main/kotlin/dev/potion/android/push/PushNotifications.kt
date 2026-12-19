package dev.potion.android.push

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import dev.potion.android.MainActivity
import dev.potion.shared.DeepLinks
import dev.potion.shared.protocol.PushPayload
import dev.potion.shared.protocol.pushChannelId

/** Canales y notificación local de Potion (decisión 0052 §3). Sin botones en esta entrega. */
object PushNotifications {
    const val CHANNEL_CONNECTION = "potion_connection"
    const val CHANNEL_PERMISSIONS = "potion_permissions"
    const val CHANNEL_ERRORS = "potion_errors"
    const val CHANNEL_VERDICTS = "potion_verdicts"
    const val CHANNEL_AGENT = "potion_agent"
    const val FOREGROUND_ID = 1001

    fun ensureChannels(ctx: Context) {
        val manager = ctx.getSystemService(NotificationManager::class.java) ?: return
        val channels = listOf(
            NotificationChannel(CHANNEL_CONNECTION, "Connection", NotificationManager.IMPORTANCE_MIN).apply {
                description = "Potion is listening for notifications."
                setSound(null, null)
                enableVibration(false)
            },
            NotificationChannel(CHANNEL_PERMISSIONS, "Permissions", NotificationManager.IMPORTANCE_HIGH),
            NotificationChannel(CHANNEL_ERRORS, "Session errors", NotificationManager.IMPORTANCE_HIGH),
            NotificationChannel(CHANNEL_VERDICTS, "Verdicts", NotificationManager.IMPORTANCE_DEFAULT),
            NotificationChannel(CHANNEL_AGENT, "Agent finished", NotificationManager.IMPORTANCE_DEFAULT),
        )
        manager.createNotificationChannels(channels)
    }

    /** Fija y discreta: importancia mínima, sin sonido ni vibración (0052 §4, costes). */
    fun foregroundNotification(ctx: Context): Notification =
        NotificationCompat.Builder(ctx, CHANNEL_CONNECTION)
            .setContentTitle("Potion · connected")
            .setContentText("This phone receives notifications from your hub.")
            .setSmallIcon(android.R.drawable.stat_notify_sync)
            .setOngoing(true)
            .setSilent(true)
            .setContentIntent(contentIntent(ctx))
            .build()

    fun show(ctx: Context, payload: PushPayload) {
        val manager = ctx.getSystemService(NotificationManager::class.java) ?: return
        val notification = NotificationCompat.Builder(ctx, pushChannelId(payload.kind))
            .setContentTitle(payload.title)
            .setContentText(payload.body.ifBlank { "Open Potion to read it." })
            .setSmallIcon(android.R.drawable.stat_notify_chat)
            .setAutoCancel(true)
            // En la pantalla de bloqueo solo se ve el título genérico (0052 §3, privacidad).
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(
                NotificationCompat.Builder(ctx, pushChannelId(payload.kind))
                    .setContentTitle("Potion · needs your attention")
                    .setSmallIcon(android.R.drawable.stat_notify_chat)
                    .build(),
            )
            .setContentIntent(contentIntent(ctx, payload))
            .build()
        manager.notify(tagToId(payload.tag), notification)
    }

    fun cancel(ctx: Context, tag: String) {
        ctx.getSystemService(NotificationManager::class.java)?.cancel(tagToId(tag))
    }

    fun cancelAll(ctx: Context) {
        val manager = ctx.getSystemService(NotificationManager::class.java) ?: return
        manager.cancel(FOREGROUND_ID)
    }

    /** Id estable por aviso: el mismo tag sustituye al anterior (turno nuevo, permiso resuelto). */
    internal fun tagToId(tag: String): Int = tag.hashCode()

    private fun contentIntent(ctx: Context, payload: PushPayload? = null): PendingIntent {
        val intent = Intent(ctx, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            // Tocar el aviso abre la sesión o la task en la web (0052 §6, 1.5, 0057 T2).
            DeepLinks.notificationRoute(payload?.kind, payload?.sessionId, payload?.taskId ?: payload?.cardId)?.let {
                data = Uri.parse("potion://${it.removePrefix("/")}")
            }
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or
            if (Build.VERSION.SDK_INT >= 23) PendingIntent.FLAG_IMMUTABLE else 0
        return PendingIntent.getActivity(ctx, 0, intent, flags)
    }
}
