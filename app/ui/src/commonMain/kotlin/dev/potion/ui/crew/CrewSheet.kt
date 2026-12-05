package dev.potion.ui.crew

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.CrewPlan
import dev.potion.shared.protocol.CrewTask
import dev.potion.shared.protocol.SessionCrew
import dev.potion.ui.components.EmptyHint
import dev.potion.ui.components.PotionSheet
import dev.potion.ui.components.SectionLabel
import dev.potion.ui.persona.PersonaLook
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.theme.Potion

/** Hoja con el detalle (`crew_sheet`): secciones «Progress» y «Subagents». */
@Composable
fun CrewSheet(crew: SessionCrew?, onDismiss: () -> Unit, look: PersonaLook = PersonaLooks.of(null)) =
    PotionSheet(onDismiss) { CrewDetail(crew, look) }

/** Contenido del detalle (estados 1, 4–7); [look] viste a la mascota de cada subagente. */
@Composable
fun CrewDetail(crew: SessionCrew?, look: PersonaLook = PersonaLooks.of(null), modifier: Modifier = Modifier) {
    Column(
        modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 12.dp).testTag("crew_sheet"),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        SectionLabel("Progress", uppercase = false)
        val plan = crew?.plan
        if (plan == null) EmptyHint("No plan reported", Modifier.testTag("crew_plan_empty")) else PlanSection(plan)
        SectionLabel("Subagents", Modifier.padding(top = 8.dp), uppercase = false)
        val agents = crew?.agents.orEmpty()
        if (agents.isEmpty()) {
            EmptyHint("No subagents yet", Modifier.testTag("crew_agents_empty"))
        } else {
            Column(Modifier.testTag("crew_agents"), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                agents.forEach { CrewAgentRow(it, look) }
            }
        }
    }
}

/** Sección «Progress» (`crew_plan`): título, fase, «2/5 tasks», barra y tareas numeradas desde 1. */
@Composable
private fun PlanSection(plan: CrewPlan) {
    Column(Modifier.fillMaxWidth().testTag("crew_plan"), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(plan.title, Modifier.weight(1f), style = MaterialTheme.typography.titleSmall)
            PlanStatusTexts(plan, tagPrefix = "crew_plan")
        }
        PlanProgress(plan)
        plan.tasks.forEachIndexed { i, task -> TaskRow(i + 1, task) }
    }
}

@Composable
private fun TaskRow(number: Int, task: CrewTask) {
    Row(Modifier.fillMaxWidth().testTag("crew_task_$number"), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("$number.", Modifier.width(22.dp), style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted, fontWeight = FontWeight.SemiBold)
        Text(task.title, style = MaterialTheme.typography.bodyMedium)
    }
}
