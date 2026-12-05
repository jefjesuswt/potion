package dev.potion.ui.crew

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.CrewPlan
import dev.potion.shared.protocol.SessionCrew
import dev.potion.ui.components.ProgressBar
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/**
 * Barra encima del compositor (`crew_band`, estados 2, 3 y 8): título, fase, «2/5 tasks» y progreso del plan, y
 * el botón «3 agents». Sin plan, «Subagents» y el botón. Tocarla abre el detalle ([onOpen]).
 */
@Composable
fun CrewBand(crew: SessionCrew, onOpen: () -> Unit, modifier: Modifier = Modifier) {
    val c = Potion.colors
    val plan = crew.plan
    Column(
        // Sin `clickable`: fusionaría los textos y sus test tags no llegarían a uiautomator.
        modifier.fillMaxWidth().clip(PotionShapes.md).background(c.surface2)
            .pointerInput(onOpen) { detectTapGestures { onOpen() } }
            .semantics { onClick { onOpen(); true } }
            .padding(horizontal = 14.dp, vertical = 8.dp).testTag("crew_band"),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(
                plan?.title ?: "Subagents", Modifier.weight(1f).testTag("crew_band_title"),
                style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis,
            )
            plan?.let { PlanStatusTexts(it) }
            if (crew.agents.isNotEmpty()) AgentsButton(crew.agents.size, onOpen)
        }
        plan?.let { PlanProgress(it, Modifier.testTag("crew_band_progress")) }
    }
}

/** «Delegate · 2/5 tasks», o «Done» en verde con el plan terminado. */
@Composable
internal fun PlanStatusTexts(plan: CrewPlan, tagPrefix: String = "crew_band") {
    val c = Potion.colors
    Text(
        planPhaseText(plan), Modifier.testTag("${tagPrefix}_phase"), style = MaterialTheme.typography.labelMedium,
        color = if (plan.finished) c.ok else c.muted, fontWeight = if (plan.finished) FontWeight.SemiBold else null,
    )
    Text(planCountText(plan), Modifier.testTag("${tagPrefix}_count"), style = MaterialTheme.typography.labelMedium, color = c.muted)
}

/** Barra fina del plan; expone su fracción para lectores de pantalla y tests. */
@Composable
internal fun PlanProgress(plan: CrewPlan, modifier: Modifier = Modifier) {
    val fraction = planFraction(plan)
    ProgressBar(
        fraction, if (plan.finished) Potion.colors.ok else Potion.colors.info,
        modifier.semantics { progressBarRangeInfo = ProgressBarRangeInfo(fraction, 0f..1f) }, height = 4.dp,
    )
}

@Composable
private fun AgentsButton(count: Int, onClick: () -> Unit) {
    Text(
        agentsCountText(count),
        Modifier.clip(PotionShapes.pill).background(Potion.colors.surface3).clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 4.dp).testTag("crew_band_agents"),
        style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold,
    )
}
