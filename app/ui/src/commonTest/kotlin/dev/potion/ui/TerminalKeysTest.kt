package dev.potion.ui

import com.johnan.terminal.core.ArrowDirection
import dev.potion.shared.protocol.BackgroundTask
import dev.potion.shared.protocol.TaskStatus
import dev.potion.ui.terminal.ExtraKey
import dev.potion.ui.terminal.arrowSequence
import dev.potion.ui.terminal.sequence
import dev.potion.ui.terminal.sidebarTasks
import dev.potion.ui.terminal.withCtrl
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class TerminalKeysTest {
    @Test fun lasFlechasSiguenElModoDelCursorQuePideLaApp() {
        assertEquals("\u001B[A", arrowSequence(ArrowDirection.UP, applicationCursorKeys = false))
        assertEquals("\u001BOA", arrowSequence(ArrowDirection.UP, applicationCursorKeys = true)) // vim, htop
        assertEquals("\u001B[1;5D", arrowSequence(ArrowDirection.LEFT, applicationCursorKeys = true, ctrl = true))
    }

    @Test fun ctrlConvierteLaSiguienteTeclaEnSuByteDeControl() {
        assertEquals("\u0003", withCtrl("c"))
        assertEquals("\u0003", withCtrl("C"))
        assertEquals("\u001B", withCtrl("["))
        assertEquals("hola", withCtrl("hola")) // texto pegado: tal cual
    }

    @Test fun laBarraMandaEscTabYFlechasYCtrlSoloSeQuedaPulsado() {
        assertEquals("\u001B", ExtraKey.Esc.sequence(false, ctrl = false))
        assertEquals("\t", ExtraKey.Tab.sequence(false, ctrl = false))
        assertEquals("\u001B[B", ExtraKey.Down.sequence(false, ctrl = false))
        assertEquals("|", ExtraKey.Pipe.sequence(false, ctrl = false))
        assertNull(ExtraKey.Ctrl.sequence(false, ctrl = false))
    }

    @Test fun elSidebarEnseñaTodasLasQueCorrenYLasUltimasTerminadas() {
        fun t(id: String, s: TaskStatus) = BackgroundTask("s", id, id, s, 0)
        val list = listOf(t("e1", TaskStatus.Completed), t("r1", TaskStatus.Running), t("e2", TaskStatus.Failed), t("e3", TaskStatus.Stopped), t("e4", TaskStatus.Completed), t("r2", TaskStatus.Running))
        assertEquals(listOf("r1", "r2", "e1", "e2", "e3"), sidebarTasks(list).map { it.taskId })
    }
}
