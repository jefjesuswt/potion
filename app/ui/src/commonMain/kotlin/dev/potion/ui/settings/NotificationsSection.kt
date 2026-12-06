package dev.potion.ui.settings

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.RowScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import dev.potion.shared.push.NotificationsRow
import dev.potion.shared.push.notificationsRow
import dev.potion.ui.components.PageSection
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.SettingRow

/**
 * Ajustes → Notifications (decisión 0052 §7, opción a). Una sola fila según la
 * prioridad del feature map: bloqueadas > sin emparejar > hub antiguo >
 * servicio apagado > hub desconectado > batería > activo.
 */
@Composable
internal fun NotificationsSection(
    access: NotificationsAccess? = null,
    onPair: () -> Unit = {},
) {
    val state = access?.state?.collectAsState()?.value
    LaunchedEffect(access) { access?.refresh() }
    if (access == null || state == null) {
        // Sin emparejar: primero el teléfono con el hub (feature map, estado 14).
        PageSection("Push") {
            StatusRow("notifications_status_unpaired", "Pair this phone with your hub first.") {
                SecondaryPill("Pair", onClick = onPair, modifier = Modifier.testTag("notifications_pair"))
            }
        }
        return
    }
    when (notificationsRow(state)) {
        NotificationsRow.Desktop -> {
            ReadOnlyNote("system notifications")
            PageSection("Push") {
                SettingRow("Desktop", "Desktop notifications are not available yet.")
            }
        }
        NotificationsRow.Blocked -> PageSection("Push") {
            StatusRow("notifications_status_blocked", "Android is blocking Potion notifications.") {
                SecondaryPill(
                    "Open Android settings", onClick = access::openSystemSettings,
                    modifier = Modifier.testTag("notifications_open_settings"),
                )
            }
        }
        NotificationsRow.Unpaired -> PageSection("Push") {
            StatusRow("notifications_status_unpaired", "Pair this phone with your hub first.") {
                SecondaryPill("Pair", onClick = onPair, modifier = Modifier.testTag("notifications_pair"))
            }
        }
        NotificationsRow.OutdatedHub -> PageSection("Push") {
            StatusRow("notifications_status_outdated", "Update the hub to send notifications here.") {
                SecondaryPill("Check again", onClick = access::retry, modifier = Modifier.testTag("notifications_retry"))
            }
        }
        NotificationsRow.Off -> PageSection("Push") {
            StatusRow("notifications_status_off", "Potion isn't listening for notifications.") {
                SecondaryPill(
                    "Turn on notifications", onClick = access::enable,
                    modifier = Modifier.testTag("notifications_enable"),
                )
            }
        }
        NotificationsRow.HubDown -> PageSection("Push") {
            StatusRow("notifications_status_hub_down", "Can't reach the hub.") {
                SecondaryPill("Check again", onClick = access::retry, modifier = Modifier.testTag("notifications_retry"))
            }
        }
        NotificationsRow.Battery -> PageSection("Push") {
            StatusRow("notifications_status_battery", "Android may stop Potion in the background.") {
                SecondaryPill(
                    "Allow background", onClick = access::allowBackground,
                    modifier = Modifier.testTag("notifications_battery"),
                )
            }
        }
        NotificationsRow.On -> PageSection("Push") {
            StatusRow("notifications_status_on", "Notifications are on · connected") {
                SecondaryPill(
                    "Send test notification", onClick = access::sendTest,
                    modifier = Modifier.testTag("notifications_test"),
                )
            }
            SettingRow("This phone receives notifications from your hub.") {
                SecondaryPill("Turn off", onClick = access::disable, modifier = Modifier.testTag("notifications_off"))
            }
        }
    }
}

/** Fila de estado con su test tag para el verificador (feature map de notificaciones). */
@Composable
private fun StatusRow(
    tag: String,
    detail: String,
    trailing: @Composable RowScope.() -> Unit,
) {
    Column(Modifier.testTag(tag)) {
        SettingRow("Status", detail, trailing)
    }
}
