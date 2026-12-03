package dev.potion.ui.debate

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.DebateGoal
import dev.potion.shared.protocol.question
import dev.potion.ui.components.GroupCard
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import dev.potion.ui.theme.Potion

/** Arriba de la sala: el tipo de objetivo, la pregunta y, al elegir, las opciones (estado 2). */
@Composable
fun DebateGoalBanner(debate: Debate) {
    val goal = debate.goal
    GroupCard(Modifier.testTag("debate_goal_banner")) {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            StatusPill(goalLabel(goal), if (goal == DebateGoal.Free) Tone.Neutral else Tone.Info)
            Text(goal.question ?: debate.topic, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            if (goal is DebateGoal.Choose) goal.options.forEachIndexed { i, o ->
                Text("${i + 1}. $o", style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted)
            }
            if (goal.question != null && debate.topic != goal.question) {
                Text(debate.topic, style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted)
            }
        }
    }
}
