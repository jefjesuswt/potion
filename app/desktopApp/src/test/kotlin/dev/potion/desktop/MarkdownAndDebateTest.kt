package dev.potion.desktop

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.AGY
import dev.potion.shared.protocol.DEBATE_HUMAN_ID
import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.DebateStatus
import dev.potion.shared.protocol.DebateTurn
import dev.potion.shared.protocol.ModelOption
import dev.potion.shared.protocol.PermissionMode
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionSettings
import dev.potion.ui.chat.ComposerFooter
import dev.potion.ui.debate.DebateScreen
import dev.potion.ui.markdown.MarkdownText
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionTheme
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class MarkdownAndDebateTest {
    private val dir = File("build/markdown-debate").apply { mkdirs() }

    @Test fun markdownRenderizaTablasCitasListasYCopiaCodigo() = runComposeUiTest {
        val sample = """
            ## Resumen de runtimes

            Cada runtime tiene su **propio límite** y *cuota separada*.

            - `claude`: límite por defecto **2**
            - `opencode`: límite por defecto **4**
            - `agy`: Gemini vía CLI, límite **2**

            > Nota: los debates sobreviven reinicios en SQLite.

            | Runtime | Default | Modelo ejemplo |
            | :--- | :---: | ---: |
            | Claude | 2 | `opus` |
            | OpenCode | 4 | `deepseek-v4.1-flash` |
            | Gemini (agy) | 2 | `gemini-4-neon-high` |

            ```yaml
            runtimeLimits:
              claude: 2
              opencode: 4
              agy: 2
            ```
        """.trimIndent()
        setContent {
            PotionTheme(dark = true) {
                Column(Modifier.fillMaxSize().background(Potion.colors.bg).padding(24.dp)) {
                    MarkdownText(sample)
                }
            }
        }
        onNodeWithText("Resumen de runtimes").assertExists()
        onNodeWithText("Runtime").assertExists()
        onNodeWithText("yaml").assertExists()
        onNodeWithText("Copy").performClick()
        onNodeWithText("Copied").assertExists()
        shot(dir, "m1-markdown")
    }

    @Test fun debateConSteerHumanoYMarkdown() = runComposeUiTest {
        val personas = listOf(
            PersonaSummary("ada", "Ada", "coordinador", "opus", color = "indigo"),
            PersonaSummary("gem", "Gem", "worker", "gemini-4-neon-high", color = "teal", runtime = AGY),
        )
        val debate = Debate(
            id = "d1",
            topic = "SQLite vs Postgres para debates",
            personaIds = listOf("ada", "gem"),
            maxTurns = 10,
            sessionIds = emptyMap(),
            turns = listOf(
                DebateTurn("ada", 0, "Con **SQLite** en modo `WAL` nos basta y sobra.", false, 1),
                DebateTurn(DEBATE_HUMAN_ID, 0, "Pensad también en reinicios del hub.", false, 2),
                DebateTurn("gem", 0, "> Buena observación\n\nAl reiniciar marcamos los abiertos como `interrupted` y el usuario los reabre escribiendo.", false, 3),
            ),
            round = 1,
            speaking = "gem",
            status = DebateStatus.Running,
            endedBy = null,
            createdAt = 1,
            updatedAt = 3,
        )
        var steered = ""
        setContent {
            PotionTheme(dark = true) {
                Surface(Modifier.fillMaxSize(), color = Potion.colors.bg) {
                    DebateScreen(debate, personas, onSteer = { steered = it }, onClose = {}, onBack = null)
                }
            }
        }
        onNodeWithText("You · steer").assertExists()
        onNodeWithText("Pensad también en reinicios del hub.").assertExists()
        onNodeWithTag("debate-composer").performTextInput("Cerrad con una tabla de pros y contras")
        onNodeWithContentDescription("Steer debate").performClick()
        assertEquals("Cerrad con una tabla de pros y contras", steered)
        shot(dir, "m2-debate-steer")
    }

    /** En el móvil: al bajar por un debate largo, las mascotas siguen arriba; y quien habla escribe en directo. */
    @Test fun debateConEscenarioFijoYTextoEnDirecto() = runComposeUiTest {
        val personas = listOf(
            PersonaSummary("ada", "Ada", "coordinador", "opus", color = "indigo"),
            PersonaSummary("kai", "Kai", "worker", "sonnet", color = "teal"),
        )
        val long = "Un turno largo con bastante texto para que la lista tenga que bajar. ".repeat(6)
        val debate = Debate(
            id = "d2", topic = "¿Monorepo o repos separados?", personaIds = listOf("ada", "kai"), maxTurns = 20,
            sessionIds = mapOf("ada" to "s-ada", "kai" to "s-kai"),
            turns = (0 until 8).map { DebateTurn(if (it % 2 == 0) "ada" else "kai", it / 2, long, false, it.toLong()) },
            round = 4, speaking = "kai", status = DebateStatus.Running, endedBy = null, createdAt = 1, updatedAt = 9,
        )
        setContent {
            PotionTheme(dark = true) {
                Surface(Modifier.size(390.dp, 760.dp), color = Potion.colors.bg) {
                    DebateScreen(debate, personas, onSteer = {}, onClose = {}, onBack = null, draft = "Yo iría a **monorepo** porque compart")
                }
            }
        }
        onNode(hasScrollToIndexAction()).performScrollToNode(hasTestTag("debate-draft"))
        onNodeWithTag("debate-draft").assertIsDisplayed()
        onNodeWithTag("debate-stage").assertIsDisplayed()
        shot(dir, "m3-debate-sticky-directo")
    }

    @Test fun pieDeAgyMuestraModelosGeminiYModos() = runComposeUiTest {
        var settings = SessionSettings("gemini-4-neon-high", null, PermissionMode.Default)
        val agyModels = listOf(
            ModelOption("gemini-4-neon-high", "Gemini 4 Neon (High)", emptyList(), runtime = AGY),
            ModelOption("gemini-3.8-flash-low", "Gemini 3.8 Flash (Low)", emptyList(), runtime = AGY),
            ModelOption("claude-opus-5-5-high", "Claude Opus 5.5 (High)", emptyList(), runtime = AGY),
        )
        setContent {
            PotionTheme(dark = true) {
                Column(Modifier.fillMaxSize().background(Potion.colors.surface).padding(24.dp)) {
                    ComposerFooter(settings, agyModels, contextTokens = 15_000, quota = null, onChange = { settings = it }, runtime = AGY)
                }
            }
        }
        onNodeWithContentDescription("Model and effort").performClick()
        onNodeWithText("Gemini").assertExists()
        onNodeWithText("Claude via agy").assertExists()
        onNodeWithText("Gemini 3.8 Flash (Low)").performClick()
        assertEquals("gemini-3.8-flash-low", settings.model)

        onNodeWithContentDescription("Permission mode").performClick()
        onNodeWithText("Accept edits").performClick()
        assertEquals(PermissionMode.AcceptEdits, settings.permissionMode)
    }
}
