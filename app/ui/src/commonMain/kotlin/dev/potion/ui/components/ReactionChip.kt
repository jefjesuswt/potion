package dev.potion.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.ui.mascot.LocalMascotReducedMotion
import dev.potion.ui.mascot.MascotCue
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.playful.Reaction
import dev.potion.ui.playful.Reactions
import dev.potion.ui.theme.Potion

private val chipShape = RoundedCornerShape(14.dp)

/**
 * La reacción del modo lúdico: mascota (si el modo la lleva) y una línea. No es modal ni se puede enfocar.
 * En `Full` la mascota hace la acción del momento; en `Subtle` se queda quieta. [reaction_mascot] dice en su
 * estado qué hace (la acción o `still`).
 */
@Composable
fun ReactionChip(reaction: Reaction, modifier: Modifier = Modifier) {
    val c = Potion.colors
    Row(
        modifier
            .testTag("reaction_chip")
            .widthIn(max = 360.dp)
            .background(c.surface, chipShape)
            .border(1.dp, c.border, chipShape)
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (reaction.pick.showMascot) {
            val look = PersonaLooks.of(reaction.persona)
            val action = reaction.pick.action
            val tagged = Modifier.testTag("reaction_mascot").semantics { stateDescription = action?.name ?: "still" }
            CompositionLocalProvider(LocalMascotReducedMotion provides (action == null || LocalMascotReducedMotion.current)) {
                PersonaMascot(look, MascotState.Idle, 28.dp, tagged, primary = look.primary, cue = action?.let { MascotCue(it, reaction.id) })
            }
        }
        Text(
            reaction.pick.text,
            Modifier.testTag("reaction_text"),
            style = MaterialTheme.typography.bodyMedium,
            color = c.fg,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** La reacción actual de [reactions], si hay. */
@Composable
fun ReactionHost(reactions: Reactions, modifier: Modifier = Modifier) {
    val current by reactions.current.collectAsState()
    current?.let { ReactionChip(it, modifier) }
}
