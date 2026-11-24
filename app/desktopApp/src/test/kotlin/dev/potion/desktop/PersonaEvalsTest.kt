package dev.potion.desktop

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.runComposeUiTest
import dev.potion.shared.protocol.EvalOutcome
import dev.potion.shared.protocol.EvalResult
import dev.potion.shared.protocol.PersonaProfile
import dev.potion.shared.protocol.VariantScore
import dev.potion.ui.persona.PersonaEditorContent
import dev.potion.ui.persona.evalWinnerLabel
import dev.potion.ui.persona.formatEvalScore
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test
import kotlin.test.assertEquals

/** Sección Evals de solo lectura en el editor de personas (docs/features/evals.md). */
@OptIn(ExperimentalTestApi::class)
class PersonaEvalsTest {
    private val kai = PersonaProfile(id = "kai", name = "Kai", role = "worker", model = "sonnet", color = "teal")
    private val sampleEval = EvalResult(
        id = "ev-1",
        createdAt = 1000L,
        basePersonaId = "kai",
        judgePersonaId = "rex",
        task = "Explica en pocas líneas qué es un git worktree.",
        rubric = "Claridad y brevedad.",
        scores = listOf(
            VariantScore("soul-breve", 9.0, "Directo al grano.", "Un worktree...", EvalOutcome.Success),
            VariantScore("soul-actual", 4.0, "Demasiado largo.", "Git es...", EvalOutcome.Success),
        ),
        winner = "soul-breve",
    )

    @Test fun personaNuevaNoMuestraSeccionEvals() = runComposeUiTest {
        setContent {
            PotionTheme(dark = true) {
                PersonaEditorContent(load = null, models = emptyList(), onSave = { _, _ -> }, onDismiss = {}, loadEvals = { listOf(sampleEval) })
            }
        }
        onNodeWithTag("persona_evals_section").assertDoesNotExist()
    }

    @Test fun personaExistenteSinCorridasMuestraEstadoVacio() = runComposeUiTest {
        setContent {
            PotionTheme(dark = true) {
                PersonaEditorContent(load = { kai }, models = emptyList(), onSave = { _, _ -> }, onDismiss = {}, loadEvals = { emptyList() })
            }
        }
        onNodeWithTag("persona_evals_empty").performScrollTo().assertIsDisplayed()
        onNodeWithText("No evals yet.").assertIsDisplayed()
    }

    @Test fun personaExistenteMuestraGanadorNotasYMotivo() = runComposeUiTest {
        setContent {
            PotionTheme(dark = true) {
                PersonaEditorContent(load = { kai }, models = emptyList(), onSave = { _, _ -> }, onDismiss = {}, loadEvals = { listOf(sampleEval) })
            }
        }
        onNodeWithTag("eval_run_ev-1").performScrollTo().assertIsDisplayed()
        onNodeWithTag("eval_winner_ev-1").assertIsDisplayed()
        onNodeWithText("Winner: soul-breve").assertIsDisplayed()
        onNodeWithText("9/10").assertIsDisplayed()
        onNodeWithText("4/10").assertIsDisplayed()
        onNodeWithText("Directo al grano.").assertIsDisplayed()
    }

    @Test fun errorAlCargarMuestraAviso() = runComposeUiTest {
        setContent {
            PotionTheme(dark = true) {
                PersonaEditorContent(load = { kai }, models = emptyList(), onSave = { _, _ -> }, onDismiss = {}, loadEvals = { error("offline") })
            }
        }
        onNodeWithTag("persona_evals_error").performScrollTo().assertIsDisplayed()
        onNodeWithText("Couldn't load evals.").assertIsDisplayed()
    }

    @Test fun helpersDeFormato() {
        assertEquals("9/10", formatEvalScore(9.0))
        assertEquals("8.5/10", formatEvalScore(8.5))
        assertEquals("Winner: soul-breve", evalWinnerLabel(sampleEval))
        assertEquals("Tie", evalWinnerLabel(sampleEval.copy(winner = "tie")))
    }
}
