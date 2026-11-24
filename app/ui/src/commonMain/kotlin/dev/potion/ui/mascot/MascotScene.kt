package dev.potion.ui.mascot

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.Dp
import kotlinx.coroutines.delay

/** Una mascota en una escena: su forma y color. */
data class MascotCast(val shape: String, val color: String, val primary: Boolean = false)

/** Lo que hacen dos mascotas juntas. */
enum class MascotDuo { Fight, LaughAt, Argue }

/** Quién actúa en un paso de la coreografía. */
internal enum class Side { Left, Right }

/** En [atMs] (desde el inicio del bucle), [who] hace [action] hacia la otra. */
internal data class DuoStep(val atMs: Int, val who: Side, val action: MascotAction)

/** Una coreografía en bucle: la cara de fondo de cada una y sus pasos. */
internal data class DuoScript(val loopMs: Int, val leftFace: MascotExpression?, val rightFace: MascotExpression?, val steps: List<DuoStep>)

internal object MascotDuos {
    /** Ataque y golpe se solapan: el golpe empieza cuando el ataque llega (≈ 40 % del Lunge). */
    private const val CONTACT_MS = 380

    fun of(d: MascotDuo): DuoScript = when (d) {
        MascotDuo.Fight -> DuoScript(
            loopMs = 6200, leftFace = MascotExpression.Angry, rightFace = MascotExpression.Angry,
            steps = listOf(
                DuoStep(600, Side.Left, MascotAction.Lunge), DuoStep(600 + CONTACT_MS, Side.Right, MascotAction.Hit),
                DuoStep(2700, Side.Right, MascotAction.Lunge), DuoStep(2700 + CONTACT_MS, Side.Left, MascotAction.Hit),
                DuoStep(4700, Side.Left, MascotAction.Angry), DuoStep(4900, Side.Right, MascotAction.Angry),
            ),
        )
        MascotDuo.LaughAt -> DuoScript(
            loopMs = 4200, leftFace = null, rightFace = MascotExpression.Angry,
            steps = listOf(
                DuoStep(300, Side.Left, MascotAction.Laugh), DuoStep(900, Side.Right, MascotAction.Angry),
                DuoStep(2300, Side.Left, MascotAction.Laugh), DuoStep(2900, Side.Right, MascotAction.Sigh),
            ),
        )
        MascotDuo.Argue -> DuoScript(
            loopMs = 4800, leftFace = MascotExpression.Angry, rightFace = MascotExpression.Skeptical,
            steps = listOf(
                DuoStep(300, Side.Left, MascotAction.Angry), DuoStep(1700, Side.Right, MascotAction.ShakeHead),
                DuoStep(2900, Side.Right, MascotAction.Angry), DuoStep(4000, Side.Left, MascotAction.ShakeHead),
            ),
        )
    }
}

/**
 * Dos mascotas que se miran y actúan juntas (pelearse, reírse de la otra, discutir), en bucle.
 * Están tan cerca que un ataque llega a tocar a la otra.
 */
@Composable
fun MascotDuoScene(left: MascotCast, right: MascotCast, duo: MascotDuo, size: Dp, modifier: Modifier = Modifier) {
    val script = MascotDuos.of(duo)
    var leftCue by remember(duo) { mutableStateOf<MascotCue?>(null) }
    var rightCue by remember(duo) { mutableStateOf<MascotCue?>(null) }
    LaunchedEffect(duo) {
        var round = 0L
        while (true) {
            var at = 0
            script.steps.sortedBy { it.atMs }.forEachIndexed { i, step ->
                delay((step.atMs - at).toLong())
                at = step.atMs
                val id = round * 100 + i
                if (step.who == Side.Left) leftCue = MascotCue(step.action, id, toward = 1)
                else rightCue = MascotCue(step.action, id, toward = -1)
            }
            delay((script.loopMs - at).toLong())
            round++
        }
    }
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(-size * 0.06f), verticalAlignment = Alignment.Bottom) {
        Mascot(left.shape, left.color, MascotState.Idle, size, primary = left.primary,
            expression = script.leftFace, look = MascotLook(0.85f, 0.05f), cue = leftCue)
        Mascot(right.shape, right.color, MascotState.Idle, size, primary = right.primary,
            expression = script.rightFace, look = MascotLook(-0.85f, 0.05f), cue = rightCue)
    }
}
