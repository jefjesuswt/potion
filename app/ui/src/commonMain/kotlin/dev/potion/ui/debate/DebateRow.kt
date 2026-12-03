package dev.potion.ui.debate

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.DebateStatus
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.persona.PersonaLooks
import androidx.compose.ui.graphics.RectangleShape
import dev.potion.ui.components.ListRow
import dev.potion.ui.components.PillSize
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import androidx.compose.ui.platform.testTag
import dev.potion.ui.components.RowDensity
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
    ListRow(
        debate.topic, onClick,
        modifier = if (compact) Modifier.padding(horizontal = 8.dp) else Modifier,
        subtitle = debateLine(debate, personas),
        subtitleColor = if (running) c.info else c.muted,
        meta = time,
        leading = { DebateAvatars(debate, personas, compact) },
        trailing = if (debate.resultReady) ({ StatusPill("Result ready", Tone.Info, Modifier.testTag("debate_result_ready_${debate.id}"), size = PillSize.Small) }) else null,
        selected = selected,
        density = if (compact) RowDensity.Compact else RowDensity.Media,
        shape = if (compact) PotionShapes.sm else RectangleShape,
    )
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
