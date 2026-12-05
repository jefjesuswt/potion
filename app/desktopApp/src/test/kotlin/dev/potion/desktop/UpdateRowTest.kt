package dev.potion.desktop

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.runComposeUiTest
import dev.potion.shared.protocol.DeployInfo
import dev.potion.shared.protocol.DeployNodeResult
import dev.potion.shared.protocol.DeployRun
import dev.potion.shared.protocol.DeployState
import dev.potion.ui.settings.UPDATE_UNAVAILABLE
import dev.potion.ui.settings.UpdateAccess
import dev.potion.ui.settings.UpdateAction
import dev.potion.ui.settings.UpdateRow
import dev.potion.ui.settings.newChangesText
import dev.potion.ui.settings.updateRowView
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse

/** docs/features/actualizar.md: fila «Version» de Ajustes → Hub (estados 1–4, 6 y 7). */
@OptIn(ExperimentalTestApi::class)
class UpdateRowTest {
    private val base = DeployInfo("77edd7f", "0.2.0", available = true, behind = 0, latest = "77edd7f", status = null)
    private fun run(state: DeployState, step: String? = "gates", commit: String? = "a1b2c3d", error: String? = null, nodes: List<DeployNodeResult>? = null) =
        DeployRun(state, step, commit, "77edd7f", 1L, error = error, nodes = nodes)

    private val behind = base.copy(behind = 3, latest = "a1b2c3d")
    private val running = behind.copy(status = run(DeployState.Running))
    private val done = base.copy(commit = "a1b2c3d", status = run(DeployState.Done, step = "nodes", nodes = listOf(DeployNodeResult("laptop", "updated"))))
    private val failed = behind.copy(status = run(DeployState.Failed, error = "bun test: 2 failing"))

    @Test fun textos() {
        assertEquals("3 new changes on main (a1b2c3d)", newChangesText(3, "a1b2c3d"))
        assertEquals("1 new change on main (a1b2c3d)", newChangesText(1, "a1b2c3d"))
        updateRowView(base).let {
            assertEquals("0.2.0 · 77edd7f", it.value)
            assertEquals("Up to date" to UpdateAction.Check, it.detail to it.action)
        }
        assertEquals("3 new changes on main (a1b2c3d)" to UpdateAction.Update, updateRowView(behind).let { it.detail to it.action })
        assertEquals(UPDATE_UNAVAILABLE to null, updateRowView(behind.copy(available = false)).let { it.detail to it.action })
        updateRowView(running).let {
            assertEquals("Updating… · gates", it.detail)
            assertFalse(it.actionEnabled)
        }
        updateRowView(done).let {
            assertEquals("Updated to a1b2c3d", it.detail)
            assertEquals(listOf("laptop: updated"), it.nodes)
        }
        // Un «done» de otro commit es viejo: manda la última comprobación.
        assertEquals("Up to date", updateRowView(done.copy(commit = "fffffff")).detail)
        updateRowView(failed).let {
            assertEquals("Update failed at gates: bun test: 2 failing", it.detail)
            assertEquals(true, it.failed)
            assertEquals(UpdateAction.Update, it.action)
        }
    }

    private fun access(info: () -> DeployInfo, start: suspend () -> Unit = {}) = UpdateAccess({ info() }, { info() }, start)

    private fun show(info: DeployInfo, assertions: androidx.compose.ui.test.ComposeUiTest.() -> Unit) = runComposeUiTest {
        setContent { PotionTheme { Column { UpdateRow(access({ info })) } } }
        waitUntil { onAllNodesWithText("0.2.0 · ${info.commit}").fetchSemanticsNodes().isNotEmpty() }
        onNodeWithTag("settings_version").assertIsDisplayed()
        onNodeWithText("Version").assertIsDisplayed()
        assertions()
    }

    @Test fun alDia() = show(base) {
        onNodeWithTag("update_detail").assertTextEquals("Up to date")
        onNodeWithTag("update_check").assertIsDisplayed()
    }

    @Test fun hayCambios() = show(behind) {
        onNodeWithTag("update_detail").assertTextEquals("3 new changes on main (a1b2c3d)")
        onNodeWithTag("update_start").assertIsDisplayed()
    }

    @Test fun noDisponible() = show(behind.copy(available = false)) {
        onNodeWithText(UPDATE_UNAVAILABLE).assertIsDisplayed()
        assertEquals(0, onAllNodesWithTag("update_start").fetchSemanticsNodes().size + onAllNodesWithTag("update_check").fetchSemanticsNodes().size)
    }

    @Test fun actualizando() = show(running) {
        onNodeWithTag("update_detail").assertTextEquals("Updating… · gates")
        onNodeWithTag("update_start").assertIsNotEnabled()
    }

    @Test fun terminado() = show(done) {
        onNodeWithTag("update_detail").assertTextEquals("Updated to a1b2c3d")
        onNodeWithText("laptop: updated").assertIsDisplayed()
    }

    @Test fun fallo() = show(failed) {
        onNodeWithTag("update_error").assertTextEquals("Update failed at gates: bun test: 2 failing")
    }

    /** «Update» manda deploy.start y la fila pasa a «Updating…»; al terminar, la consulta cada 2 s la deja en «Updated to». */
    @Test fun actualizarLanzaElDespliegueYConsulta() = runComposeUiTest {
        var current = behind
        var starts = 0
        val access = access({ current }, start = { starts++; current = running })
        setContent { PotionTheme { Column { UpdateRow(access) } } }
        waitUntil { onAllNodesWithTag("update_start").fetchSemanticsNodes().isNotEmpty() }
        onNodeWithTag("update_start").performClick()
        waitUntil { onAllNodesWithText("Updating… · gates").fetchSemanticsNodes().isNotEmpty() }
        assertEquals(1, starts)
        current = done
        mainClock.advanceTimeBy(2_100)
        waitUntil(timeoutMillis = 5_000) { onAllNodesWithText("Updated to a1b2c3d").fetchSemanticsNodes().isNotEmpty() }
        onNodeWithText("0.2.0 · a1b2c3d").assertIsDisplayed()
    }
}
