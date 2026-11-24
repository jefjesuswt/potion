package dev.potion.ui.persona

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.Dp
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.mascot.MascotCue
import dev.potion.ui.mascot.MascotExpression
import dev.potion.ui.mascot.MascotLook
import dev.potion.ui.mascot.MascotOutfit
import dev.potion.ui.mascot.MascotState

/**
 * La mascota de una persona tal como se ve en la app: su forma, su color y el sombrero de su rol.
 * [gaze] es hacia dónde mira (en [Mascot] se llama `look`, que aquí ya es el aspecto de la persona).
 */
@Composable
fun PersonaMascot(
    look: PersonaLook,
    state: MascotState,
    size: Dp,
    modifier: Modifier = Modifier,
    primary: Boolean = false,
    expression: MascotExpression? = null,
    gaze: MascotLook? = null,
    cue: MascotCue? = null,
) = Mascot(
    look.shape, look.color, state, size, modifier,
    primary = primary, expression = expression, look = gaze, cue = cue, outfit = MascotOutfit(look.hat),
)
