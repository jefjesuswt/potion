package dev.potion.ui

import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.components.contextFraction
import dev.potion.ui.chat.formatUsd
import dev.potion.ui.components.effortLabel
import dev.potion.ui.components.modeLabel
import dev.potion.ui.components.modelLabel
import dev.potion.ui.environment.breadcrumb
import dev.potion.ui.environment.recentFolders
import dev.potion.ui.chat.sessionLabel
import dev.potion.shared.client.normalizeHubUrl
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.mascot.MascotHat
import dev.potion.ui.persona.listMascot
import dev.potion.ui.persona.toMascot
import dev.potion.ui.persona.tone
import dev.potion.ui.sessions.PersonaGroup
import dev.potion.shared.protocol.CardStatus
import dev.potion.ui.board.EvidenceView
import dev.potion.ui.board.takesVerdict
import dev.potion.ui.app.NavItem
import dev.potion.ui.app.settingsSection
import dev.potion.ui.chat.resetsIn
import dev.potion.shared.client.HubError
import dev.potion.ui.components.Tone
import dev.potion.ui.settings.SettingsSection
import dev.potion.ui.settings.compactionNotice
import dev.potion.ui.settings.filterSections
import dev.potion.ui.settings.isMemoryFullError
import dev.potion.ui.settings.knowledgeUsageTone
import dev.potion.ui.persona.personaId
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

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

    @Test fun personasConYSinSesionesSeOrdenanSinRomper() {
        // Regresión: con `?: 0` (Int) frente a `updatedAt` (Long) la comparación lanzaba ClassCastException
        // en cuanto una persona tenía sesiones y otra no (la app de Android se cerraba al crear la primera).
        val vera = PersonaSummary("vera", "Vera", "verificador", "haiku", "amber")
        val groups = PersonaGroup.build(listOf(vera, kai), listOf(session("k", "kai", SessionState.Running, updated = 5)))
        assertEquals(listOf("kai", "vera"), groups.map { it.persona.id })
    }

    @Test fun losColoresAntiguosDePersonaSeTraducenALaPaleta() {
        assertEquals("violet", PersonaLooks.of(ada).color)
        assertEquals("flask", PersonaLooks.of(ada).shape)
        assertEquals(true, PersonaLooks.of(ada).primary)
        assertEquals("teal", PersonaLooks.of(kai).color)
    }

    @Test fun cadaRolLlevaSuSombrero() {
        fun hat(role: String) = PersonaLooks.of(PersonaSummary("x", "X", role, "m", null, null)).hat
        assertEquals(MascotHat.Captain, hat("coordinador"))
        assertEquals(MascotHat.HardHat, hat("worker"))
        assertEquals(MascotHat.Detective, hat("verificador"))
        assertEquals(MascotHat.GradCap, hat("revisor"))
        assertEquals(MascotHat.None, hat("disenadora"))
        assertEquals(MascotHat.None, PersonaLooks.of(null as PersonaSummary?).hat)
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

    @Test fun lasCarpetasRecientesNoRepitenNiIncluyenLaDeChats() {
        assertEquals(listOf("/a", "/b"), recentFolders(listOf("/a", "/home/yo/.potion/chats", "/a", "/b")))
        // Hub en Windows: la carpeta de chats también se quita y el nombre es el último tramo.
        assertEquals(listOf("C:\\code\\potion"), recentFolders(listOf("C:\\Users\\yo\\.potion\\chats", "C:\\code\\potion")))
        assertEquals("potion", dev.potion.ui.environment.Environment.Folder("C:\\code\\potion\\").name)
        assertEquals("/", dev.potion.ui.environment.Environment.Folder("/").name)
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

    @Test fun elTableroMuestraLasSieteColumnasConFiltroYProyecto() {
        fun card(id: String, status: dev.potion.shared.protocol.CardStatus, dir: String = "/p/potion", verdicts: Int = 0, updated: Long = 1) =
            dev.potion.shared.protocol.Card(
                id, dir, id, "", status = status, assignees = emptyList(), evidence = emptyList(), comments = emptyList(), createdAt = 1, updatedAt = updated,
                verdicts = List(verdicts) { dev.potion.shared.protocol.Verdict("v$it", dev.potion.shared.protocol.VerdictValue.FAIL, "r", emptyList(), dev.potion.shared.protocol.Actor.Human, 1) },
            )
        val cards = listOf(card("a", CardStatus.Review, updated = 1), card("b", CardStatus.Review, verdicts = 1, updated = 2), card("c", CardStatus.Blocked, dir = "/p/other"))
        val all = dev.potion.ui.board.boardColumns(cards, dev.potion.ui.board.BoardFilter.All)
        assertEquals(CardStatus.entries, all.map { it.first })
        assertEquals(listOf("b", "a"), all.first { it.first == CardStatus.Review }.second.map { it.id }, "recientes arriba")
        assertEquals(listOf("b"), dev.potion.ui.board.boardColumns(cards, dev.potion.ui.board.BoardFilter.WithVerdict).flatMap { it.second }.map { it.id })
        assertEquals(listOf(CardStatus.Review), dev.potion.ui.board.boardColumns(cards, dev.potion.ui.board.BoardFilter.WithVerdict).map { it.first }, "con filtro, sin columnas vacías")
        assertEquals(listOf(CardStatus.Blocked), dev.potion.ui.board.boardColumns(cards, dev.potion.ui.board.BoardFilter.Blocked).map { it.first })
        assertEquals(listOf("/p/other", "/p/potion"), dev.potion.ui.board.projectsOf(cards))
        assertEquals("potion", dev.potion.ui.components.folderName("/home/u/potion/"))
    }

    @Test fun elFiltroArchivedNoMuestraColumnas() {
        fun card(id: String, archived: Long? = null) = dev.potion.shared.protocol.Card(
            id, "/p", id, "", status = dev.potion.shared.protocol.CardStatus.Done, assignees = emptyList(),
            evidence = emptyList(), verdicts = emptyList(), comments = emptyList(), createdAt = 1, updatedAt = 1, archivedAt = archived,
        )
        val cards = listOf(card("a"), card("b", archived = 7))
        // El tablero solo enseña no archivadas; el filtro Archived no pinta columnas (lo lista la vista).
        assertEquals(listOf("a"), cards.filter { it.archivedAt == null }.map { it.id })
        assertEquals(emptyList(), dev.potion.ui.board.boardColumns(cards, dev.potion.ui.board.BoardFilter.Archived))
        assertEquals(listOf("b"), cards.filter { it.archivedAt != null }.map { it.id })
    }

    @Test fun laEvidenciaSeAbreSegunSuTipoYLaHoraEsRelativa() {
        assertEquals(EvidenceView.Image, dev.potion.ui.board.evidenceView("login-after.PNG"))
        assertEquals(EvidenceView.Video, dev.potion.ui.board.evidenceView("flow.mp4"))
        assertEquals(EvidenceView.Table, dev.potion.ui.board.evidenceView("decisions.tsv"))
        assertEquals(EvidenceView.External, dev.potion.ui.board.evidenceView("trace.zip"))
        assertEquals("now", dev.potion.ui.board.ago(1_000, 30_000))
        assertEquals("5 min ago", dev.potion.ui.board.ago(0, 5 * 60_000))
        assertEquals("2 d ago", dev.potion.ui.board.ago(0, 49 * 3_600_000L))
    }

    @Test fun elTsvSeLeeComoTablaYLasFilasCortasSeRellenan() {
        val rows = dev.potion.ui.board.parseTsv("time\tphase\tresult\r\n12:02\tPlan\tdone\n\n12:15\tVerify\n")
        assertEquals(listOf(listOf("time", "phase", "result"), listOf("12:02", "Plan", "done"), listOf("12:15", "Verify", "")), rows)
        assertEquals(emptyList(), dev.potion.ui.board.parseTsv(""))
    }

    @Test fun laNuevaVerificacionSePideAQuienDioUnFailOBlocked() {
        val vera = dev.potion.shared.protocol.Actor.Session("s-vera", "vera")
        fun card(vararg v: Pair<dev.potion.shared.protocol.VerdictValue, dev.potion.shared.protocol.Actor>) = dev.potion.shared.protocol.Card(
            "c1", "/p", "Login", "", status = CardStatus.Review, assignees = emptyList(), evidence = emptyList(), comments = emptyList(), createdAt = 1, updatedAt = 1,
            verdicts = v.mapIndexed { i, (value, by) -> dev.potion.shared.protocol.Verdict("v$i", value, "r", emptyList(), by, 1) },
        )
        val P = dev.potion.shared.protocol.VerdictValue.PASS
        val F = dev.potion.shared.protocol.VerdictValue.FAIL
        assertEquals(vera, dev.potion.ui.board.reverifyTarget(card(P to vera, F to vera)))
        assertEquals(null, dev.potion.ui.board.reverifyTarget(card(F to vera, P to vera)), "el último manda")
        val rex = PersonaSummary("rex", "Rex", "revisor", "deepseek", "red", runtime = "opencode")
        assertEquals(listOf(rex), dev.potion.ui.board.reviewers(listOf(ada, kai, rex)))
        assertEquals(listOf(kai), dev.potion.ui.board.reviewers(listOf(ada, kai)), "sin revisores, cualquiera salvo el coordinador")
        assertEquals(null, dev.potion.ui.board.reverifyTarget(card(F to dev.potion.shared.protocol.Actor.Human)), "a ti no se te pide")
        assertEquals(null, dev.potion.ui.board.reverifyTarget(card()))
        assertTrue(dev.potion.ui.board.reverifyMessage(card()).contains("c1"))
        assertEquals(listOf(CardStatus.InProgress, CardStatus.Review, CardStatus.Verified, CardStatus.Blocked), CardStatus.entries.filter { it.takesVerdict() })
    }

    @Test fun alSoltarElDestinoEsLaColumnaBajoElPuntero() {
        val drag = dev.potion.ui.board.CardDrag()
        val card = dev.potion.shared.protocol.Card(
            "c1", "/p", "Login", "", status = CardStatus.Review, assignees = emptyList(), evidence = emptyList(), verdicts = emptyList(), comments = emptyList(), createdAt = 1, updatedAt = 1,
        )
        drag.place(CardStatus.Review, androidx.compose.ui.geometry.Rect(0f, 0f, 100f, 500f))
        drag.place(CardStatus.Verified, androidx.compose.ui.geometry.Rect(110f, 0f, 210f, 500f))
        drag.start(card, androidx.compose.ui.geometry.Offset(40f, 30f), androidx.compose.ui.unit.IntSize(80, 60), androidx.compose.ui.geometry.Offset(10f, 10f))
        drag.by(androidx.compose.ui.geometry.Offset(20f, 0f))
        assertEquals(null, drag.target, "sigue en su columna")
        drag.by(androidx.compose.ui.geometry.Offset(100f, 30f))
        assertEquals(CardStatus.Verified, drag.target)
        assertEquals(androidx.compose.ui.geometry.Offset(160f, 60f), drag.ghostTopLeft, "la copia sigue al puntero")
        assertEquals(card to CardStatus.Verified, drag.drop())
        assertEquals(null, drag.card)
        drag.start(card, androidx.compose.ui.geometry.Offset(40f, 30f), androidx.compose.ui.unit.IntSize(80, 60), androidx.compose.ui.geometry.Offset(10f, 10f))
        drag.by(androidx.compose.ui.geometry.Offset(0f, 900f))
        assertEquals(null, drag.drop(), "fuera de toda columna")
    }

    @Test fun lasColumnasDeLaTablaLlenanElAnchoSinBajarDelMinimo() {
        fun widths(available: Float) = dev.potion.ui.board.tsvColumnWidths(listOf(50f, 100f, 300f), available, 96f).map { kotlin.math.round(it * 10) / 10 }
        assertEquals(listOf(111.1f, 222.2f, 666.7f), widths(1000f), "sobra: todo escala")
        assertEquals(listOf(50f, 97.1f, 152.9f), widths(300f), "falta: se reparte a quien no llega a su ancho")
        assertEquals(listOf(50f, 96f, 96f), widths(200f), "no cabe: el mínimo, con scroll")
    }

    @Test fun elTableroPoneEnCadaFilaLasColumnasQueCaben() {
        fun grid(w: Float) = dev.potion.ui.board.boardGrid(w, 7, 220f, 12f)
        assertEquals(dev.potion.ui.board.BoardGrid(3, 294f), grid(906f), "~910 dp: 3 por fila")
        assertEquals(7, grid(1700f).perRow, "pantalla ancha: todas en una fila")
        assertEquals(dev.potion.ui.board.BoardGrid(1, 150f), grid(150f), "móvil estrecho: una por fila, a todo el ancho")
        assertEquals(dev.potion.ui.board.BoardGrid(1, 360f), dev.potion.ui.board.boardGrid(1200f, 1, 220f, 12f, 360f), "una sola columna (filtro): no se estira")
    }

    @Test fun laBusquedaDelSidebarFiltraPersonasYSesiones() {
        fun session(id: String, persona: String, title: String) = SessionSummary(id, persona, "/p/potion", title, dev.potion.shared.protocol.SessionState.Idle, createdAt = 1, updatedAt = 1)
        val personas = listOf(PersonaSummary("ada", "Ada", "coordinador", "opus"), PersonaSummary("kai", "Kai", "worker", "sonnet"))
        val groups = PersonaGroup.build(personas, listOf(session("s1", "kai", "pantalla de login"), session("s2", "kai", "bug del carrito")))
        val f = { q: String -> dev.potion.ui.sessions.filterGroups(groups, q).map { g -> g.persona.id to g.sessions.map { it.id } } }
        assertEquals(listOf("ada" to emptyList<String>(), "kai" to listOf("s1", "s2")), f(" "))
        assertEquals(listOf("kai" to listOf("s1", "s2")), f("SONNET"), "por modelo: con todas sus sesiones")
        assertEquals(listOf("kai" to listOf("s2")), f("carrito"), "por sesión: solo las que coinciden")
        assertEquals(listOf("ada" to emptyList<String>()), f("coordinator"), "por rol, en inglés")
        assertEquals(emptyList(), f("nadie"))
    }

    @Test fun reinicioDeLaCuotaEnTiempoRelativo() {
        val now = 1_000_000_000L * 1000
        val sec = now / 1000
        assertEquals("Resets in 25 min", resetsIn(sec + 25 * 60, now))
        assertEquals("Resets in 2 h 10 min", resetsIn(sec + 130 * 60, now))
        assertEquals("Resets in 5 h", resetsIn(sec + 5 * 3600, now))
        assertEquals("Resets in 3 d", resetsIn(sec + 3 * 86_400 + 60, now))
        assertEquals("Resets now", resetsIn(sec - 10, now))
        assertEquals("Reset time unknown", resetsIn(null, now))
    }

    @Test fun busquedaDeAjustesYSeccionDelPie() {
        assertEquals(SettingsSection.entries, filterSections(" "))
        assertEquals(listOf(SettingsSection.Personas), filterSections("mascot"))
        assertEquals(listOf(SettingsSection.Providers), filterSections("opencode"))
        assertEquals(listOf(SettingsSection.General), filterSections("Dark"))
        assertEquals(listOf(SettingsSection.Knowledge), filterSections("learnings"))
        assertEquals(SettingsSection.General, SettingsSection.entries[0])
        assertEquals(SettingsSection.Knowledge, SettingsSection.entries[1])
        assertTrue(SettingsSection.entries.none { it.label == "You" })
        assertTrue(NavItem.entries.none { it.label == "Memory" })
        assertTrue(NavItem.entries.any { it == NavItem.Routines })
        assertEquals(SettingsSection.Evals, NavItem.Evals.settingsSection())
        assertEquals(null, NavItem.Permissions.settingsSection())
    }

    @Test fun conocimientoCalculaUsoErroresYCompactacion() {
        assertEquals(Tone.Info, knowledgeUsageTone(1000, 2200))
        assertEquals(Tone.Info, knowledgeUsageTone(1870, 2200))
        assertEquals(Tone.Warn, knowledgeUsageTone(1871, 2200))
        assertEquals(Tone.Err, knowledgeUsageTone(2201, 2200))

        assertTrue(isMemoryFullError(HubError("memory_full", "full")))
        assertTrue(isMemoryFullError(IllegalStateException("MEMORY.md is full (max 2200 chars).")))
        assertTrue(isMemoryFullError(IllegalStateException("MEMORY_MAX")))
        assertTrue(!isMemoryFullError(IllegalStateException("network timeout")))

        assertEquals(null, compactionNotice(emptyList()))
        assertEquals("Replaces 1 line", compactionNotice(listOf("- old")))
        assertEquals("Replaces 2 lines", compactionNotice(listOf("- a", "- b")))
    }

    @Test fun idDeUnaPersonaNuevaSaleDeSuNombre() {
        assertEquals("lia-perez", personaId("  Lía Pérez "))
        assertEquals("r2-d2", personaId("R2·D2!"))
        assertEquals("", personaId("¿?"))
    }

    @Test fun laMascotaEnLaListaMiraSuChatEnReposo() {
        assertEquals(dev.potion.ui.mascot.MascotState.Reading, SessionState.Idle.listMascot())
        assertEquals(dev.potion.ui.mascot.MascotState.Reading, SessionState.Stopped.listMascot())
        assertEquals(dev.potion.ui.mascot.MascotState.Reading, SessionState.Queued.listMascot())
        assertEquals(dev.potion.ui.mascot.MascotState.Idle, SessionState.Queued.toMascot())
        assertEquals(Tone.Warn, SessionState.Queued.tone())
        assertEquals(dev.potion.ui.mascot.MascotState.Running, SessionState.Running.listMascot())
        assertEquals(dev.potion.ui.mascot.MascotState.WaitingPermission, SessionState.WaitingPermission.listMascot())
    }
}
