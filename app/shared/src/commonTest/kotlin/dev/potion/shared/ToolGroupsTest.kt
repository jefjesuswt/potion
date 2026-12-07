package dev.potion.shared

import dev.potion.shared.transcript.GroupedItem
import dev.potion.shared.transcript.ToolGroup
import dev.potion.shared.transcript.ToolKind
import dev.potion.shared.transcript.TranscriptItem
import dev.potion.shared.transcript.groupTools
import dev.potion.shared.transcript.readableSummary
import dev.potion.shared.transcript.toolKindOf
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Espejo de `transcript_test.rs` (agrupación). */
class ToolGroupsTest {
    private fun tool(id: String, name: String, done: Boolean = true, error: Boolean = false) =
        TranscriptItem.Tool(id, name, "$name $id", result = if (done) "ok" else null, isError = error, ts = 0, output = if (done) "out $id" else null)

    private fun agent(text: String = "mirando…") =
        TranscriptItem.Agent("m1", text, streaming = false, ts = 0)

    @Test fun tresBashSeguidosSonUnGrupo() {
        val items = listOf(tool("t1", "Bash"), tool("t2", "Bash"), tool("t3", "Bash"))
        val grouped = groupTools(items)
        assertEquals(1, grouped.size)
        val g = grouped.single() as GroupedItem.Group
        assertEquals("Bash", g.group.name)
        assertEquals(listOf("t1", "t2", "t3"), g.group.tools.map { it.toolUseId })
    }

    @Test fun cambioDeTipoEmpiezaOtroGrupo() {
        val items = listOf(tool("t1", "Bash"), tool("t2", "Bash"), tool("t3", "Edit"))
        val grouped = groupTools(items)
        assertEquals(2, grouped.size)
        val first = (grouped[0] as GroupedItem.Group).group
        assertEquals(listOf("t1", "t2"), first.tools.map { it.toolUseId })
        val second = grouped[1] as GroupedItem.Single
        assertEquals("t3", (second.item as TranscriptItem.Tool).toolUseId)
    }

    @Test fun elTextoDelAgenteCortaElGrupo() {
        val items = listOf(tool("t1", "Bash"), agent(), tool("t2", "Bash"))
        val grouped = groupTools(items)
        assertEquals(3, grouped.size)
        assertTrue(grouped[0] is GroupedItem.Single)
        assertTrue(grouped[1] is GroupedItem.Single)
        assertTrue(grouped[2] is GroupedItem.Single)
    }

    @Test fun ultimaSinSalidaEsGrupoEnCurso() {
        val items = listOf(tool("t1", "Bash"), tool("t2", "Bash", done = false))
        val grouped = groupTools(items)
        val g = (grouped.single() as GroupedItem.Group).group
        assertTrue(g.running, "el grupo con la última sin resultado está en curso")
        assertEquals(2, g.tools.size)
    }

    @Test fun unaSueltaNoSeAgrupa() {
        val items = listOf(tool("t1", "Bash"))
        val grouped = groupTools(items)
        assertEquals(1, grouped.size)
        assertTrue(grouped.single() is GroupedItem.Single)
    }

    @Test fun errorMarcaElGrupo() {
        val items = listOf(tool("t1", "Bash"), tool("t2", "Bash", error = true))
        val g = ((groupTools(items).single() as GroupedItem.Group).group)
        assertTrue(g.hasError)
        assertEquals("t1", (g as ToolGroup).tools.first().toolUseId)
    }

    @Test fun elTipoMapeaABashEditReadSearchMcpAgentYGenerico() {
        assertEquals(ToolKind.Bash, toolKindOf("Bash"))
        assertEquals(ToolKind.Edit, toolKindOf("Edit"))
        assertEquals(ToolKind.Edit, toolKindOf("Write"))
        assertEquals(ToolKind.Edit, toolKindOf("MultiEdit"))
        assertEquals(ToolKind.Edit, toolKindOf("NotebookEdit"))
        assertEquals(ToolKind.Read, toolKindOf("Read"))
        assertEquals(ToolKind.Search, toolKindOf("Grep"))
        assertEquals(ToolKind.Search, toolKindOf("Glob"))
        assertEquals(ToolKind.Mcp, toolKindOf("mcp__potion__board_get"))
        assertEquals(ToolKind.Mcp, toolKindOf("mcp__otro__algo"))
        assertEquals(ToolKind.Agent, toolKindOf("Task"))
        assertEquals(ToolKind.Other, toolKindOf("WebFetch"))
    }

    @Test fun elResumenLegibleNoMuestraJsonCrudo() {
        assertEquals("Bash · ls", readableSummary("Bash · ls"))
        assertEquals(
            "projectDir: /tmp/p, limit: 5",
            readableSummary("{\"projectDir\": \"/tmp/p\", \"limit\": 5}"),
        )
        assertEquals("…", readableSummary("{}"))
        assertEquals("…", readableSummary("{mal"))
    }

    @Test fun elResumenTruncadoEnsenaLoQueCupo() {
        assertEquals("…", readableSummary("{\"pro"))
        assertEquals(
            "projectDir: /tmp/p",
            readableSummary("{\"projectDir\": \"/tmp/p\", \"lim"),
        )
    }
}
