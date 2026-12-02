package dev.potion.ui

import dev.potion.shared.data.withEvent
import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.DebateStatus
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionEvent
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.debate.withoutDebateSessions
import dev.potion.ui.sessions.PersonaGroup
import dev.potion.ui.sessions.filterGroups
import dev.potion.ui.sessions.filterLoosePotionSessions
import dev.potion.ui.sessions.looseRowPreview
import dev.potion.ui.sessions.plainPreview
import dev.potion.ui.sessions.rowPreview
import dev.potion.ui.sessions.sessionRowSubtitle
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

    @Test fun plainPreviewQuitaMarkdownEnListasYBusqueda() {
        assertEquals("2 commits en main", plainPreview("**2 commits** en `main`"))
        assertEquals("Título punto uno punto dos", plainPreview("# Título\n\n- punto uno\n- _punto dos_"))
        assertEquals("Mira docs ahora", plainPreview("Mira [docs](https://example.com/guide) ahora"))
        assertEquals("primero segundo", plainPreview("1. primero\n2. segundo"))
        assertEquals("usa snake_case_var", plainPreview("usa snake_case_var"))
        assertEquals("truncado en git status", plainPreview("**truncado** en `git status"))
        assertEquals("2 commits listos", rowPreview(session("m", preview = "**2 commits** `listos`"), nova))
        val loose = SessionSummary("l1", "loose-claude", "/p", "Claude Code · work", SessionState.Idle, preview = "Mira [el PR](https://x.y) con **2 commits**", createdAt = 1, updatedAt = 1)
        assertEquals("Mira el PR con 2 commits", looseRowPreview(loose))

        val groups = PersonaGroup.build(listOf(nova), listOf(session("m", title = "Nova · repo", preview = "**2 commits** en [docs](https://example.com)")))
        assertEquals(listOf("m"), filterGroups(groups, "2 commits").flatMap { it.sessions }.map { it.id })
        assertEquals(emptyList(), filterGroups(groups, "**"), "la búsqueda no debe casar con sintaxis markdown cruda")
        assertEquals(emptyList(), filterGroups(groups, "https://example.com"), "la búsqueda no debe casar con la URL oculta del enlace")
        assertEquals(listOf("l1"), filterLoosePotionSessions(listOf(loose), listOf(nova), "2 commits").map { it.id })
        assertEquals(emptyList(), filterLoosePotionSessions(listOf(loose), listOf(nova), "https://x.y"))
        // Una sesión de persona que aún no está en la lista no es una sesión suelta («Claude Code»).
        val ada = loose.copy(id = "a1", personaId = "ada", kind = null)
        assertEquals(listOf("l1"), filterLoosePotionSessions(listOf(loose, ada), listOf(nova), "").map { it.id })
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

    @Test fun sesionEnColaMuestraQueuedYExplicacionAunqueTengaPrimerMensaje() {
        val queued = session("q1", preview = "Hola, mira los logs").copy(state = SessionState.Queued)
        assertEquals("Queued · Starts when a slot frees up", rowPreview(queued, nova))
        assertEquals("Queued · Starts when a slot frees up", sessionRowSubtitle(queued, pending = 0))
        val queuedLoose = SessionSummary("ql1", "loose-claude", "/p", "Claude Code · work", SessionState.Queued, preview = "Primer mensaje", createdAt = 1, updatedAt = 1)
        assertEquals("Queued · Starts when a slot frees up", looseRowPreview(queuedLoose))
    }
}
