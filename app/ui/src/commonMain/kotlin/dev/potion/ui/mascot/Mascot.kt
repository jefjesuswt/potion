package dev.potion.ui.mascot

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.takeOrElse
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp

/**
 * Reduced motion (PORTING.md §Reduced motion): no transforms animate, no glances, blinks stay, overlays
 * become static glyphs. Compose Multiplatform has no common OS hook, so the app provides it (default off).
 */
val LocalMascotReducedMotion = compositionLocalOf { false }

/**
 * Colour of the surface behind the avatar, used for the badge rings (the web's `--pm-ring`).
 * Unspecified = white in light theme, #1A1B1E in dark.
 */
val LocalMascotRingColor = compositionLocalOf { Color.Unspecified }

/**
 * Animated persona mascot, a 1:1 port of design/mascots/potion-mascots.js. [shape] and [color] are the web
 * ids ("flask", "circle"… / "violet", "teal"…, see [MascotShapes] and [MascotPalette]); unknown ids fall back
 * to flask / ink. [primary] adds the coordinator star badge. [dark] picks the dark palette variants.
 *
 * Más expresiva:
 * - [expression] fuerza una cara (enfadada, triste, sorprendida…); null = la de su [state].
 * - [look] fija hacia dónde mira (la cabeza gira en 3D para acompañar); null = mira sola a su aire.
 * - [cue] le pide una acción (saltar, reírse, atacar, recibir un golpe…); cambiar su id la repite.
 * - [outfit] le pone sombrero o prenda (cada rol trae el suyo en PersonaLooks).
 */
@Composable
fun Mascot(
    shape: String,
    color: String,
    state: MascotState,
    size: Dp,
    modifier: Modifier = Modifier,
    primary: Boolean = false,
    dark: Boolean = isSystemInDarkTheme(),
    expression: MascotExpression? = null,
    look: MascotLook? = null,
    cue: MascotCue? = null,
    outfit: MascotOutfit = MascotOutfit.None,
) {
    val input = MascotInput(
        shape = MascotShapes.byId(shape),
        color = MascotPalette.byId(color),
        state = state,
        tier = SizeTier.of(size.value),
        dark = dark,
        reducedMotion = LocalMascotReducedMotion.current,
        expression = expression,
        look = look,
        cue = cue,
        outfit = outfit,
    )
    val ring = LocalMascotRingColor.current.takeOrElse { MascotUiColors.ring(dark) }
    val animator = remember { MascotAnimator() }
    val time = rememberMascotTime()
    val label = "${input.shape.name} — ${MascotStateSpecs.of(state).label}"
    MascotCanvas(
        animator, input, primary, ring, { time.longValue },
        modifier.size(size).semantics { contentDescription = label },
    )
}

/** Stateless drawing surface: samples [animator] at [nowMs] on every draw. Tests drive it with a fixed time. */
@Composable
internal fun MascotCanvas(
    animator: MascotAnimator,
    input: MascotInput,
    primary: Boolean,
    ring: Color,
    nowMs: () -> Long,
    modifier: Modifier,
) {
    Canvas(modifier) {
        drawMascot(input.shape, input.tier, animator.frame(nowMs(), input), primary, ring, input.dark, input.outfit)
    }
}
