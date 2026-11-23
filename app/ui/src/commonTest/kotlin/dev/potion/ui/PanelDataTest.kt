package dev.potion.ui

import dev.potion.shared.protocol.SessionEvent
import dev.potion.shared.protocol.SessionEventEnvelope
import dev.potion.shared.protocol.Usage
import dev.potion.shared.transcript.Transcript
import dev.potion.shared.transcript.TranscriptReducer
import dev.potion.ui.panel.DiffLineKind
import dev.potion.ui.panel.PanelView
import dev.potion.ui.panel.currentTool
import dev.potion.ui.panel.diffBody
import dev.potion.ui.panel.finishedTurns
import dev.potion.ui.panel.terminalEntries
import dev.potion.ui.panel.togglePanel
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class PanelDataTest {
    private fun ev(seq: Long, e: SessionEvent) = SessionEventEnvelope(seq, "s1", seq, e)
    private val t = TranscriptReducer.reduceAll(
        Transcript.Empty,
        listOf(
            ev(1, SessionEvent.ToolUse("a", "Bash", "Bash · ls", null)),
            ev(2, SessionEvent.ToolResult("a", false, "a.txt b.txt", output = "a.txt\nb.txt")),
            ev(3, SessionEvent.ToolUse("b", "Read", "Read · a.txt", null)),
            ev(4, SessionEvent.TurnEnd(SessionEvent.TurnEnd.Outcome.Success, 1, 0.0, Usage(0, 0, 0, 0))),
            ev(5, SessionEvent.ToolUse("c", "Bash", "Bash · ./gradlew test", null)),
        ),
    )

    @Test fun laTerminalSoloLlevaLosBashConSuSalida() {
        val e = terminalEntries(t)
        assertEquals(listOf("ls", "./gradlew test"), e.map { it.command })
        assertEquals("a.txt\nb.txt", e[0].output)
        assertEquals(true, e[1].running)
    }

    @Test fun laHerramientaEnCursoEsLaUltimaSinResultado() {
        assertEquals("c", currentTool(t)?.toolUseId)
        assertNull(currentTool(Transcript.Empty))
        assertEquals(1, finishedTurns(t))
    }

    @Test fun elDiffSinCabeceraYConCadaLineaClasificada() {
        val d = "diff --git a/x b/x\nindex 1..2\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-viejo\n+nuevo\n igual\n"
        assertEquals(listOf(DiffLineKind.Hunk, DiffLineKind.Removed, DiffLineKind.Added, DiffLineKind.Context), diffBody(d).map { it.first })
    }

    @Test fun tocarElIconoAbiertoCierraElPanel() {
        assertEquals(PanelView.Diff, togglePanel(null, PanelView.Diff))
        assertNull(togglePanel(PanelView.Diff, PanelView.Diff))
        assertEquals(PanelView.Terminal, togglePanel(PanelView.Diff, PanelView.Terminal))
    }
}
