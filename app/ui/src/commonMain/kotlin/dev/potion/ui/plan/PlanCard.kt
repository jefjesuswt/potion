package dev.potion.ui.plan

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.PlanReview
import dev.potion.shared.protocol.PlanStatus
import dev.potion.ui.components.GroupCard
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/** Textos y tono del estado de un plan, compartidos por la tarjeta, el resumen y el documento. */
fun planStatusText(p: PlanReview): String = when (p.status) {
    PlanStatus.Pending -> if (p.awaiting) "Waiting for your review" else "Not waiting"
    PlanStatus.ChangesRequested -> "Agent is revising…"
    PlanStatus.Approved -> "Approved"
    PlanStatus.Expired -> "Expired"
}

fun planCardTitle(p: PlanReview): String = when (p.status) {
    PlanStatus.Pending -> "Plan ready for review"
    PlanStatus.ChangesRequested -> "Changes requested"
    PlanStatus.Approved -> "Plan approved"
    PlanStatus.Expired -> "Plan review expired"
}

fun planTone(p: PlanReview): Tone = when (p.status) {
    PlanStatus.Pending -> Tone.Warn
    PlanStatus.ChangesRequested -> Tone.Info
    PlanStatus.Approved -> Tone.Ok
    PlanStatus.Expired -> Tone.Neutral
}

fun planMeta(p: PlanReview): String = "v${p.versions.lastOrNull()?.version ?: 1} · ${p.comments.size} comments"

@Composable
fun PlanStatusPill(p: PlanReview, modifier: Modifier = Modifier) = StatusPill(planStatusText(p), planTone(p), modifier)

/** Tarjeta del plan en el chat (`plan_card`): qué pasa con el plan y "Review plan". */
@Composable
fun PlanCard(plan: PlanReview, onOpen: () -> Unit, modifier: Modifier = Modifier) {
    val c = Potion.colors
    val tint = when (planTone(plan)) { Tone.Warn -> c.warn; Tone.Info -> c.info; Tone.Ok -> c.ok; else -> c.muted }
    GroupCard(modifier.testTag("plan_card").then(if (plan.awaiting) Modifier.border(1.dp, c.warnFill.copy(alpha = 0.5f), PotionShapes.lg) else Modifier)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.size(36.dp).background(c.surface2, PotionShapes.sm), contentAlignment = Alignment.Center) {
                Icon(PotionIcons.Map, null, Modifier.size(18.dp), tint = tint)
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(planCardTitle(plan), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = tint)
                Text(plan.title, style = MaterialTheme.typography.bodyMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(planMeta(plan), style = MaterialTheme.typography.bodySmall, color = c.muted)
            }
        }
        if (plan.awaiting) PrimaryPill("Review plan", onOpen) else SecondaryPill("Review plan", onOpen)
    }
}

/** Contenido de la sección "Plan" de la vista Agent (`agent_plan_row`): tocarla abre el documento. */
@Composable
fun PlanSummary(plan: PlanReview?, onOpen: () -> Unit) {
    val c = Potion.colors
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (plan == null) {
            Text("No plan yet", style = MaterialTheme.typography.bodyMedium, color = c.muted)
        } else {
            Column(
                Modifier.fillMaxWidth().testTag("agent_plan_row").background(c.surface2, PotionShapes.md)
                    .clickable(role = Role.Button, onClick = onOpen).padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Icon(PotionIcons.Map, null, Modifier.size(18.dp), tint = c.fg)
                    Text(plan.title, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    Icon(PotionIcons.ChevronRight, null, Modifier.size(16.dp), tint = c.muted)
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PlanStatusPill(plan)
                    Text(planMeta(plan), style = MaterialTheme.typography.bodySmall, color = c.muted)
                }
            }
        }
    }
}
