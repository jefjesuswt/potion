package dev.potion.ui

import dev.potion.shared.data.withEvent
import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.DebateStatus
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionEvent
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.debate.withoutDebateSessions
import dev.potion.ui.sessions.rowPreview
import kotlin.test.Test
import kotlin.test.assertEquals

/** La fila de la lista de conversaciones: el último mensaje como vista previa, y sin las sesiones de debate. */
class SessionRowTest {
    private val nova = PersonaSummary("nova", "Nova", "worker", "sonnet", "red")
    private fun session(id: String, title: String = "Nova · Chat $id", preview: String? = null) =
        SessionSummary(id, "nova", "/p", title, SessionState.Stopped, preview = preview, createdAt = 1, updatedAt = 1)

    @Test fun laFilaMuestraElUltimoMensajeEnUnaLineaYSinMensajesElEstado() {
        assertEquals("Hola, te cuento: dos cosas", rowPreview(session("a", preview = "  Hola, te cuento:\n\n dos cosas "), nova))
        assertEquals("Nova · Stopped", rowPreview(session("b"), nova))
    }

    @Test fun unMensajeNuevoPasaASerLaVistaPreviaYLoDemasNo() {
        val s = session("a", preview = "viejo")
        assertEquals("¿y ahora?", s.withEvent(5, SessionEvent.UserMessage("¿y ahora?", SessionEvent.UserMessage.Mode.Queue)).preview)
        assertEquals("respuesta", s.withEvent(5, SessionEvent.Text("m1", "respuesta")).preview)
        val other = s.withEvent(9, SessionEvent.TextDelta("m1", "resp"))
        assertEquals("viejo", other.preview)
        assertEquals(9, other.updatedAt)
    }

    @Test fun lasSesionesDeDebateNoSalenNiSiendoDeUnDebateQueYaNoExiste() {
        val debate = Debate("d1", "tabs", listOf("nova"), 10, mapOf("nova" to "in-debate"), emptyList(), 1, null, DebateStatus.Closed, null, 0, 0)
        val all = listOf(session("chat"), session("in-debate", "Nova · Debate: tabs"), session("orphan", "Nova · Debate: convergencia instrumental."))
        assertEquals(listOf("chat"), all.withoutDebateSessions(listOf(debate)).map { it.id })
    }
}
