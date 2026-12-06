package dev.potion.shared.push

import dev.potion.shared.client.ConnectionState

/** Lo que la plataforma lee del teléfono (permiso, servicio, batería). Puro para poder probarlo. */
data class PushDeviceFlags(
    val notificationsBlocked: Boolean = false,
    val paired: Boolean = true,
    val serviceOn: Boolean = false,
    val batteryUnrestricted: Boolean = true,
    val desktop: Boolean = false,
)

/**
 * Estado real del teléfono y del hub para Ajustes → Notifications (decisión 0052 §7, opción a).
 * Lo rellena cada plataforma: Android con el permiso, el servicio y la batería; el escritorio con [desktop].
 */
data class NotificationsState(
    val notificationsBlocked: Boolean = false,
    val paired: Boolean = true,
    val serviceOn: Boolean = false,
    val hubDown: Boolean = false,
    val batteryUnrestricted: Boolean = true,
    val outdatedHub: Boolean = false,
    val desktop: Boolean = false,
)

/** Combina conexión, detalle del hub y teléfono en un solo estado. Sin memoria: al reconectar se sale de HubDown aunque falle `push.status` (el detalle nulo con hub conectado es «hub antiguo»). */
fun resolveNotificationsState(
    connection: ConnectionState?,
    detail: String?,
    flags: PushDeviceFlags,
): NotificationsState = NotificationsState(
    notificationsBlocked = flags.notificationsBlocked,
    paired = flags.paired,
    serviceOn = flags.serviceOn,
    hubDown = connection != null && connection !is ConnectionState.Connected,
    batteryUnrestricted = flags.batteryUnrestricted,
    // Sin push.status el hub es anterior a la 0052: pide actualizar.
    outdatedHub = connection is ConnectionState.Connected && detail == null,
    desktop = flags.desktop,
)

/** Una sola fila visible, en orden de prioridad (feature map de notificaciones, estados A). */
enum class NotificationsRow {
    Blocked,
    Unpaired,
    OutdatedHub,
    Off,
    HubDown,
    Battery,
    On,
    Desktop,
}

/** bloqueadas > sin emparejar > hub antiguo > servicio apagado > hub desconectado > batería > activo. */
fun notificationsRow(s: NotificationsState): NotificationsRow = when {
    s.desktop -> NotificationsRow.Desktop
    s.notificationsBlocked -> NotificationsRow.Blocked
    !s.paired -> NotificationsRow.Unpaired
    s.outdatedHub -> NotificationsRow.OutdatedHub
    !s.serviceOn -> NotificationsRow.Off
    s.hubDown -> NotificationsRow.HubDown
    !s.batteryUnrestricted -> NotificationsRow.Battery
    else -> NotificationsRow.On
}
