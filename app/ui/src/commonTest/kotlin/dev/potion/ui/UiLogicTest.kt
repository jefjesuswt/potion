package dev.potion.ui

import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.chat.contextFraction
import dev.potion.ui.chat.formatUsd
import dev.potion.ui.chat.effortLabel
import dev.potion.ui.chat.modeLabel
import dev.potion.ui.chat.modelLabel
import dev.potion.ui.environment.breadcrumb
import dev.potion.ui.environment.recentFolders
import dev.potion.ui.sessions.PersonaTap
import dev.potion.ui.sessions.personaTap
import dev.potion.ui.chat.sessionLabel
import dev.potion.ui.pairing.normalizeHubUrl
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.sessions.PersonaGroup
import kotlin.test.Test
import kotlin.test.assertEquals

class UiLogicTest {
    private fun session(id: String, persona: String, state: SessionState, updated: Long = 1) =
        SessionSummary(id, persona, "/p", "Ada · $id", state, parentSessionId = null, createdAt = 1, updatedAt = updated)

    private val ada = PersonaSummary("ada", "Ada", "coordinador", "opus", "purple")
    private val kai = PersonaSummary("kai", "Kai", "worker", "sonnet", "teal")

    @Test fun laUrlDelHubSeNormalizaAlWebSocket() {
        assertEquals("ws://100.1.2.3:7317/ws", normalizeHubUrl("100.1.2.3:7317"))
        assertEquals("ws://host:7317/ws", normalizeHubUrl("http://host:7317/"))
        assertEquals("wss://host/ws", normalizeHubUrl("https://host"))
        assertEquals("ws://127.0.0.1:7317/ws", normalizeHubUrl(" ws://127.0.0.1:7317/ws "))
    }

    @Test fun elCoordinadorVaPrimeroYSuMascotaMuestraLaSesionMasUrgente() {
        val groups = PersonaGroup.build(
            listOf(kai, ada),
            listOf(session("a", "ada", SessionState.Running), session("b", "ada", SessionState.WaitingPermission), session("k", "kai", SessionState.Idle, updated = 99)),
        )
        assertEquals(listOf("ada", "kai"), groups.map { it.persona.id })
        assertEquals(SessionState.WaitingPermission, groups.first().headline)
    }

    @Test fun losColoresAntiguosDePersonaSeTraducenALaPaleta() {
        assertEquals("violet", PersonaLooks.of(ada).color)
        assertEquals("flask", PersonaLooks.of(ada).shape)
        assertEquals(true, PersonaLooks.of(ada).primary)
        assertEquals("teal", PersonaLooks.of(kai).color)
    }

    @Test fun elTituloDeSesionNoRepiteLaPersona() {
        assertEquals("plan fase 2", sessionLabel(session("x", "ada", SessionState.Idle).copy(title = "Ada · plan fase 2")))
        assertEquals("suelta", sessionLabel(session("x", "ada", SessionState.Idle).copy(title = "suelta")))
    }

    @Test fun elCosteSeMuestraEnCentimos() {
        assertEquals("<$0.01", formatUsd(0.004))
        assertEquals("$0.01", formatUsd(0.0097))
        assertEquals("$1.05", formatUsd(1.049))
    }

    @Test fun tocarUnaPersonaPlegadaLaDespliegaYDesplegadaAbreUnChatNuevo() {
        assertEquals(PersonaTap.Expand, personaTap(expanded = false))
        assertEquals(PersonaTap.NewChat, personaTap(expanded = true))
    }

    @Test fun lasCarpetasRecientesNoRepitenNiIncluyenLaDeChats() {
        assertEquals(listOf("/a", "/b"), recentFolders(listOf("/a", "/home/yo/.potion/chats", "/a", "/b")))
    }

    @Test fun laRutaSePartePorTramosNavegables() {
        assertEquals(listOf("/" to "/", "home" to "/home", "yo" to "/home/yo"), breadcrumb("/home/yo"))
        assertEquals(listOf("/" to "/"), breadcrumb("/"))
    }

    @Test fun pieDelCompositor() {
        assertEquals("Haiku 5.5", modelLabel("haiku"))
        assertEquals("claude-x", modelLabel("claude-x"))
        assertEquals(0.25f, contextFraction(50_000))
        assertEquals(1f, contextFraction(999_000))
    }

    @Test fun etiquetasDelPie() {
        assertEquals("Opus 5.5 (1M)", modelLabel("claude-opus-5-5[1m]", listOf(dev.potion.shared.protocol.ModelOption("claude-opus-5-5[1m]", "Opus 5.5 (1M)"))))
        assertEquals("Default", effortLabel(null))
        assertEquals("Manual", modeLabel(dev.potion.shared.protocol.PermissionMode.Default))
    }
}
