package dev.potion.shared.push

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
