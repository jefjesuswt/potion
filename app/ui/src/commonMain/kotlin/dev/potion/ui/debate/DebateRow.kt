package dev.potion.ui.debate

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.DebateStatus
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/**
 * Un debate en la lista (portada móvil o sidebar de escritorio): las mascotas del grupo solapadas,
 * el tema, la hora y a quién le toca (o por qué se cerró).
 */
@Composable
fun DebateItem(
    debate: Debate,
    personas: List<PersonaSummary>,
    time: String,
    selected: Boolean = false,
    compact: Boolean = false,
    onClick: () -> Unit,
) {
    val c = Potion.colors
    val running = debate.status == DebateStatus.Running
    val rowMod = if (compact) {
        Modifier.fillMaxWidth().padding(horizontal = 8.dp).clip(PotionShapes.sm)
            .background(if (selected) c.surface3 else Color.Transparent, PotionShapes.sm)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 8.dp)
    } else {
        Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 10.dp)
    }
    Row(
        rowMod,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(if (compact) 10.dp else 14.dp),
    ) {
        DebateAvatars(debate, personas, compact)
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    debate.topic,
                    style = if (compact) MaterialTheme.typography.bodyMedium else MaterialTheme.typography.titleSmall,
                    maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f),
                )
                Text(time, style = MaterialTheme.typography.bodySmall, color = c.muted, modifier = Modifier.padding(start = 8.dp))
            }
            Text(
                debateLine(debate, personas),
                style = if (compact) MaterialTheme.typography.bodySmall else MaterialTheme.typography.bodyMedium,
                color = if (running) c.info else c.muted,
                maxLines = 1, overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

/** Las mascotas del grupo solapadas (hasta 3): la que tiene el turno corre; las demás miran el debate. */
@Composable
private fun DebateAvatars(debate: Debate, personas: List<PersonaSummary>, compact: Boolean) {
    val running = debate.status == DebateStatus.Running
    val box = if (compact) 36.dp else 44.dp
    val size = if (compact) 22.dp else 26.dp
    val step = if (compact) 7 else 9
    val drop = if (compact) 13 else 16
    val stepY = if (compact) 5 else 6
    Box(Modifier.size(box)) {
        debate.personaIds.take(3).forEachIndexed { i, id ->
            val look = PersonaLooks.of(personas.firstOrNull { it.id == id })
            val state = if (running && id == debate.speaking) MascotState.Running else MascotState.Reading
            PersonaMascot(look, state, size, Modifier.padding(start = (i * step).dp, top = (if (i == 1) drop else i * stepY).dp))
        }
    }
}
