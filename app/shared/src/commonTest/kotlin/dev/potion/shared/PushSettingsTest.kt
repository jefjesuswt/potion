package dev.potion.shared

import dev.potion.shared.client.ConnectionState
import dev.potion.shared.push.NotificationsRow
import dev.potion.shared.push.NotificationsState
import dev.potion.shared.push.PushDeviceFlags
import dev.potion.shared.push.notificationsRow
import dev.potion.shared.push.resolveNotificationsState
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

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

    private val connected = ConnectionState.Connected("0.39.0")
    private val flagsOn = PushDeviceFlags(paired = true, serviceOn = true)

    @Test fun alReconectarSaleDeHubDownAunqueFallePushStatus() {
        // push.status nulo con hub conectado = hub antiguo, no «Can't reach the hub».
        val state = resolveNotificationsState(connected, null, flagsOn)
        assertFalse(state.hubDown)
        assertTrue(state.outdatedHub)
        assertEquals(NotificationsRow.OutdatedHub, notificationsRow(state))
    }

    @Test fun conDetalleSaleDeHubDownYMuestraActivo() {
        val state = resolveNotificationsState(connected, "minimal", flagsOn)
        assertFalse(state.hubDown)
        assertFalse(state.outdatedHub)
        assertEquals(NotificationsRow.On, notificationsRow(state))
    }

    @Test fun desconectadoSigueEnHubDown() {
        val state = resolveNotificationsState(ConnectionState.Disconnected("se cayó", 1_000), "minimal", flagsOn)
        assertTrue(state.hubDown)
        assertEquals(NotificationsRow.HubDown, notificationsRow(state))
    }
}
