package dev.potion.shared

import dev.potion.shared.push.NotificationsRow
import dev.potion.shared.push.NotificationsState
import dev.potion.shared.push.notificationsRow
import kotlin.test.Test
import kotlin.test.assertEquals

/** Prioridad de la fila de Ajustes → Notifications (feature map, estados A, orden de la 0052 §7). */
class PushSettingsTest {
    private val base = NotificationsState(paired = true, serviceOn = true)

    @Test fun bloqueadasGanaATodo() {
        val row = notificationsRow(base.copy(notificationsBlocked = true, paired = false, serviceOn = false))
        assertEquals(NotificationsRow.Blocked, row)
    }

    @Test fun sinEmparejarVaAntesQueApagado() {
        val row = notificationsRow(base.copy(paired = false, serviceOn = false))
        assertEquals(NotificationsRow.Unpaired, row)
    }

    @Test fun apagadoVaAntesQueSinConexion() {
        val row = notificationsRow(base.copy(serviceOn = false, hubDown = true))
        assertEquals(NotificationsRow.Off, row)
    }

    @Test fun hubAntiguoNoPideEncenderElServicio() {
        val row = notificationsRow(base.copy(outdatedHub = true, serviceOn = false))
        assertEquals(NotificationsRow.OutdatedHub, row)
    }

    @Test fun sinConexionVaAntesQueBateria() {
        val row = notificationsRow(base.copy(hubDown = true, batteryUnrestricted = false))
        assertEquals(NotificationsRow.HubDown, row)
    }

    @Test fun sinExclusionDeBateriaAvisaAunqueEsteActivo() {
        val row = notificationsRow(base.copy(batteryUnrestricted = false))
        assertEquals(NotificationsRow.Battery, row)
    }

    @Test fun todoEnOrdenMuestraActivo() {
        assertEquals(NotificationsRow.On, notificationsRow(base))
    }

    @Test fun elEscritorioNoTieneNotificacionesDeSistema() {
        assertEquals(NotificationsRow.Desktop, notificationsRow(base.copy(desktop = true)))
    }
}
