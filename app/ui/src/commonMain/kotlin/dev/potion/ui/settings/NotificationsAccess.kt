package dev.potion.ui.settings

import androidx.compose.runtime.compositionLocalOf
import dev.potion.shared.push.NotificationsState
import kotlinx.coroutines.flow.StateFlow

/**
 * Estado y acciones de Ajustes → Notifications en cada plataforma (decisión 0052 §7).
 * Android lo rellena con el permiso, el servicio y la batería; el escritorio dice que
 * aún no hay notificaciones de sistema. Null = sin emparejar (se pide emparejar).
 */
interface NotificationsAccess {
    val state: StateFlow<NotificationsState>
    fun refresh()
    fun enable()
    fun disable()
    fun sendTest()
    fun retry()
    fun openSystemSettings()
    fun allowBackground()
}

/** Lo provee cada plataforma alrededor de [dev.potion.ui.app.PotionApp] (Android real, escritorio fijo). */
val LocalNotificationsAccess = compositionLocalOf<NotificationsAccess?> { null }
