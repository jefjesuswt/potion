package dev.potion.ui.crew

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.CrewAgent
import dev.potion.shared.protocol.CrewAgentStatus
import dev.potion.ui.persona.PersonaLook
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.theme.Potion

/** Un subagente (`crew_agent_<id>`, estados 5–7): mascota, tipo, descripción, estado, y modelo y contexto. */
@Composable
fun CrewAgentRow(agent: CrewAgent, look: PersonaLook, modifier: Modifier = Modifier) {
    val c = Potion.colors
    Row(
        modifier.fillMaxWidth().testTag("crew_agent_${agent.id}"),
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        PersonaMascot(look, agentMascot(agent.status), 32.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(agent.type, style = MaterialTheme.typography.labelMedium, color = c.muted)
            Text(agent.description, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(
                agentStatusText(agent), style = MaterialTheme.typography.bodySmall,
                color = when (agent.status) {
                    CrewAgentStatus.Done -> c.ok
                    CrewAgentStatus.Failed -> c.err
                    else -> c.fg
                },
            )
            agentMetaText(agent)?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.muted) }
        }
    }
}
