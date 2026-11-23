package dev.potion.ui.settings

import androidx.compose.runtime.Composable
import dev.potion.ui.components.PageSection
import dev.potion.ui.components.SettingRow
import dev.potion.ui.components.SettingValue
import dev.potion.ui.components.SoonTag
import dev.potion.ui.components.StatusTag

// Evals y Skills & MCP: el sitio en la UI ya existe; el contenido llega en la fase 4 (SPEC §19).

/** Evals a ciegas de `soul.md` (hoy con hub/scripts/eval-souls.ts). */
@Composable
internal fun EvalsSection() {
    PageSection("Blind soul evals", "The reviewer scores two variants of a soul.md under neutral labels, so it can't tell which is which.") {
        SettingRow("No eval runs in this hub yet", "Today they run from hub/scripts/eval-souls.ts", first = true)
        SettingRow("New eval from the app") { SoonTag() }
    }
    PageSection("Decision logs", "Each card keeps .potion/runs/<card>/decisions.tsv; the reviewer audits it.") {
        SettingRow("Open them from a card's evidence on the Board", first = true)
    }
}

/** Herramientas de los agentes: el MCP del hub y los skills. */
@Composable
internal fun SkillsSection() {
    PageSection("MCP servers") {
        SettingRow("potion", "Built into the hub: sessions, board, evidence and verdicts. Each role gets only its tools.", first = true) {
            StatusTag("Built in", ok = true)
        }
        SettingRow("Add an MCP server") { SoonTag() }
    }
    PageSection("Skills", "Reusable instructions a persona can load.") {
        SettingRow("show-me-your-work", "Keep a decisions.tsv while working", first = true) { SettingValue("Suggested") }
        SettingRow("create-verification-skill", "Turn a manual check into a script") { SettingValue("Suggested") }
        SettingRow("Install and manage skills") { SoonTag() }
    }
}
