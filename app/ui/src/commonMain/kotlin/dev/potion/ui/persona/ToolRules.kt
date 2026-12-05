package dev.potion.ui.persona

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.PersonaTools
import dev.potion.ui.components.IconAction
import dev.potion.ui.components.LabeledField
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.SegmentChip
import dev.potion.ui.components.SegmentStyle

/** Una regla habitual del editor de permisos. La tabla es la de `protocol/examples/tool-rules.json` (ToolRulesParityTest). */
data class ToolRule(val id: String, val rules: List<String>, val label: String)

val ToolRuleCatalog = listOf(
    ToolRule("read", listOf("Read", "Grep", "Glob"), "Read and search files"),
    ToolRule("edit", listOf("Edit", "Write"), "Edit files"),
    ToolRule("bash", listOf("Bash"), "Run any command"),
    ToolRule("git_read", listOf("Bash(git status)", "Bash(git diff *)", "Bash(git log *)"), "Look at git (status, diff, log)"),
    ToolRule("git_commit", listOf("Bash(git commit *)"), "Make commits"),
    ToolRule("git_push", listOf("Bash(git push *)"), "Push to the remote"),
    ToolRule("git_force", listOf("Bash(git push --force *)"), "Force push"),
    ToolRule("rm_rf", listOf("Bash(rm -rf *)"), "Delete folders (rm -rf)"),
    ToolRule("web", listOf("WebFetch", "WebSearch"), "Browse the web"),
)

enum class ToolRuleState { Allow, Ask, Deny }

/** Allow si todas sus reglas están en allow; Deny si todas están en deny; si no, Ask. */
fun PersonaTools.stateOf(rule: ToolRule): ToolRuleState = when {
    allow.containsAll(rule.rules) -> ToolRuleState.Allow
    deny.containsAll(rule.rules) -> ToolRuleState.Deny
    else -> ToolRuleState.Ask
}

/** Quita las reglas de las dos listas y las pone en la que toque (en ninguna para Ask). */
fun PersonaTools.withState(rule: ToolRule, state: ToolRuleState): PersonaTools {
    val a = allow - rule.rules.toSet()
    val d = deny - rule.rules.toSet()
    return when (state) {
        ToolRuleState.Allow -> PersonaTools(a + rule.rules, d)
        ToolRuleState.Deny -> PersonaTools(a, d + rule.rules)
        ToolRuleState.Ask -> PersonaTools(a, d)
    }
}

/** Una regla propia (fuera del catálogo) y la lista en la que está. */
data class CustomToolRule(val rule: String, val allowed: Boolean)

private val catalogRules = ToolRuleCatalog.flatMap { it.rules }.toSet()

/** Las reglas que no son del catálogo, primero las de allow y luego las de deny, en su orden. */
fun PersonaTools.customRules(): List<CustomToolRule> =
    allow.filter { it !in catalogRules }.map { CustomToolRule(it, true) } +
        deny.filter { it !in catalogRules }.map { CustomToolRule(it, false) }

fun PersonaTools.withoutCustom(c: CustomToolRule): PersonaTools =
    if (c.allowed) copy(allow = allow - c.rule) else copy(deny = deny - c.rule)

/** Añade una regla propia; vacía o ya presente en cualquiera de las listas, no cambia nada. */
fun PersonaTools.withCustom(text: String, allowed: Boolean): PersonaTools {
    val rule = text.trim()
    if (rule.isEmpty() || rule in allow || rule in deny) return this
    return if (allowed) copy(allow = allow + rule) else copy(deny = deny + rule)
}

/** Sección «Tools» del editor de personas (docs/features/permisos-persona.md). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ToolRulesSection(tools: PersonaTools, onChange: (PersonaTools) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("Tools", style = MaterialTheme.typography.labelLarge)
        ToolRuleCatalog.forEach { rule ->
            val state = tools.stateOf(rule)
            Column(Modifier.fillMaxWidth().testTag("tool_rule_${rule.id}"), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(rule.label, style = MaterialTheme.typography.bodyMedium)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    ToolRuleState.entries.forEach { s ->
                        SegmentChip(s.name, state == s, Modifier.testTag("tool_rule_${rule.id}_${s.name.lowercase()}")) { onChange(tools.withState(rule, s)) }
                    }
                }
            }
        }
        Text("Other rules", style = MaterialTheme.typography.labelLarge)
        val custom = tools.customRules()
        if (custom.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            custom.forEachIndexed { i, c ->
                SegmentChip(
                    (if (c.allowed) "✓ " else "✕ ") + c.rule, false, Modifier.testTag("tool_custom_$i"), style = SegmentStyle.Soft,
                    trailing = { IconAction(PotionIcons.Close, "Remove ${c.rule}", { onChange(tools.withoutCustom(c)) }, Modifier.testTag("tool_custom_remove_$i"), size = 24.dp) },
                ) {}
            }
        }
        var input by remember { mutableStateOf("") }
        LabeledField(null, input, "Add a rule, e.g. Bash(npm test)", fieldModifier = Modifier.testTag("tool_custom_input")) { input = it }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            SecondaryPill("Allow", { onChange(tools.withCustom(input, true)); input = "" }, Modifier.testTag("tool_custom_allow"))
            SecondaryPill("Deny", { onChange(tools.withCustom(input, false)); input = "" }, Modifier.testTag("tool_custom_deny"))
        }
    }
}
