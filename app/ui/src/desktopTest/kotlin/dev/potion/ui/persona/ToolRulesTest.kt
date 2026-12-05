package dev.potion.ui.persona

import dev.potion.shared.protocol.PersonaTools
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertSame

/** Catálogo y lógica pura de docs/features/permisos-persona.md, con los datos de Kai. */
class ToolRulesTest {
    private val kai = PersonaTools(
        allow = listOf("Read", "Grep", "Glob", "mcp__potion__board_get"),
        deny = listOf("Bash(git push *)", "Bash(rm -rf *)"),
    )
    private fun rule(id: String) = ToolRuleCatalog.first { it.id == id }

    @Test fun laTablaCoincideConElJson() {
        val file = File(System.getProperty("potion.protocolExamples") ?: error("falta potion.protocolExamples"), "tool-rules.json")
        val fromJson = Json.parseToJsonElement(file.readText()).jsonObject.getValue("rules").jsonArray.map { el ->
            val r = el.jsonObject
            ToolRule(
                r.getValue("id").jsonPrimitive.content,
                r.getValue("rules").jsonArray.map { it.jsonPrimitive.content },
                r.getValue("label").jsonObject.getValue("en").jsonPrimitive.content,
            )
        }
        assertEquals(fromJson, ToolRuleCatalog)
    }

    @Test fun estadosDeKai() {
        val states = ToolRuleCatalog.associate { it.id to kai.stateOf(it) }
        assertEquals(ToolRuleState.Allow, states["read"])
        assertEquals(ToolRuleState.Deny, states["git_push"])
        assertEquals(ToolRuleState.Deny, states["rm_rf"])
        assertEquals(setOf("read", "git_push", "rm_rf"), states.filterValues { it != ToolRuleState.Ask }.keys)
    }

    @Test fun mitadEnAllowEsAsk() {
        assertEquals(ToolRuleState.Ask, PersonaTools(allow = listOf("Read")).stateOf(rule("read")))
    }

    @Test fun cambiarEstado() {
        val ask = kai.withState(rule("rm_rf"), ToolRuleState.Ask)
        assertEquals(listOf("Bash(git push *)"), ask.deny)
        assertEquals(kai.allow, ask.allow)
        val allow = kai.withState(rule("git_push"), ToolRuleState.Allow)
        assertEquals(kai.allow + "Bash(git push *)", allow.allow)
        assertEquals(listOf("Bash(rm -rf *)"), allow.deny)
        val deny = kai.withState(rule("read"), ToolRuleState.Deny)
        assertEquals(listOf("mcp__potion__board_get"), deny.allow)
        assertEquals(kai.deny + listOf("Read", "Grep", "Glob"), deny.deny)
    }

    @Test fun propias() {
        assertEquals(listOf(CustomToolRule("mcp__potion__board_get", true)), kai.customRules())
        val more = kai.copy(deny = kai.deny + "Bash(curl *)")
        assertEquals(listOf(CustomToolRule("mcp__potion__board_get", true), CustomToolRule("Bash(curl *)", false)), more.customRules())
    }

    @Test fun quitarPropia() {
        val t = kai.withoutCustom(kai.customRules()[0])
        assertEquals(listOf("Read", "Grep", "Glob"), t.allow)
        assertEquals(kai.deny, t.deny)
    }

    @Test fun anadirPropia() {
        assertEquals(kai.allow + "Bash(npm test)", kai.withCustom("  Bash(npm test) ", true).allow)
        assertEquals(kai.deny + "Bash(curl *)", kai.withCustom("Bash(curl *)", false).deny)
        assertSame(kai, kai.withCustom("   ", true))
        assertSame(kai, kai.withCustom("Bash(rm -rf *)", true))
        assertSame(kai, kai.withCustom("Read", false))
    }
}
