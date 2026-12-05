package dev.potion.desktop

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.test.ComposeUiTest
import dev.potion.shared.protocol.PersonaProfile
import dev.potion.shared.protocol.PersonaTools
import dev.potion.ui.persona.PersonaEditorContent
import dev.potion.ui.persona.ToolRuleCatalog
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test
import kotlin.test.assertEquals

/** Sección «Tools» del editor de personas: estados 1, 2, 4 y 5 de docs/features/permisos-persona.md. */
@OptIn(ExperimentalTestApi::class)
class ToolRulesUiTest {
    private val kai = PersonaProfile(
        id = "kai", name = "Kai", role = "worker", model = "sonnet", color = "teal",
        tools = PersonaTools(
            allow = listOf("Read", "Grep", "Glob", "mcp__potion__board_get"),
            deny = listOf("Bash(git push *)", "Bash(rm -rf *)"),
        ),
    )

    private fun ComposeUiTest.editKai(onSave: (PersonaProfile) -> Unit = {}) = setContent {
        PotionTheme(dark = true) { PersonaEditorContent(load = { kai }, models = emptyList(), onSave = { p, _ -> onSave(p) }, onDismiss = {}) }
    }

    private fun ComposeUiTest.tag(t: String): SemanticsNodeInteraction = onNodeWithTag(t).performScrollTo()

    @Test fun estado1_reglasHabituales() = runComposeUiTest {
        editKai()
        onNodeWithText("Tools").performScrollTo().assertIsDisplayed()
        val expected = mapOf("read" to "allow", "git_push" to "deny", "rm_rf" to "deny")
        ToolRuleCatalog.forEach { r ->
            val on = expected[r.id] ?: "ask"
            tag("tool_rule_${r.id}").assertIsDisplayed()
            listOf("allow", "ask", "deny").forEach { s ->
                val n = tag("tool_rule_${r.id}_$s")
                if (s == on) n.assertIsSelected() else n.assertIsNotSelected()
            }
        }
    }

    @Test fun estado2_cambiarUnaYGuardar() = runComposeUiTest {
        var saved: PersonaProfile? = null
        editKai { saved = it }
        tag("tool_rule_rm_rf_ask").performClick()
        tag("tool_rule_rm_rf_ask").assertIsSelected()
        onNodeWithText("Save").performClick()
        val t = saved!!.tools
        assertEquals(listOf("Bash(git push *)"), t.deny)
        assertEquals(kai.tools.allow, t.allow)
    }

    @Test fun estado4y5_anadirYQuitarPropia() = runComposeUiTest {
        var saved: PersonaProfile? = null
        editKai { saved = it }
        tag("tool_custom_0").assertTextContains("✓ mcp__potion__board_get")
        tag("tool_custom_input").performTextInput("Bash(npm test)")
        tag("tool_custom_allow").performClick()
        tag("tool_custom_1").assertTextContains("✓ Bash(npm test)")
        tag("tool_custom_input").assert(SemanticsMatcher.expectValue(SemanticsProperties.EditableText, AnnotatedString("")))
        tag("tool_custom_remove_0").performClick()
        tag("tool_custom_0").assertTextContains("✓ Bash(npm test)")
        onNodeWithTag("tool_custom_1").assertDoesNotExist()
        onNodeWithText("Save").performClick()
        assertEquals(listOf("Read", "Grep", "Glob", "Bash(npm test)"), saved!!.tools.allow)
    }
}
