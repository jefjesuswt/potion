package dev.potion.ui.mascot

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/** Color de los efectos que no son de la mascota (choque, vena, estrellas). */
private val EFFECT_YELLOW = Color(0xFFFFC21A)
private val EFFECT_RED = Color(0xFFE0444E)

/** Los efectos de la acción en curso, alrededor del cuerpo (viewBox de la mascota). */
internal fun DrawScope.drawEffects(shape: MascotShape, a: ActionFrame, ink: MascotInk) {
    if (a.effects.isEmpty()) return
    val t = a.effectMs
    if (MascotEffect.Impact in a.effects) drawImpact(shape, a.toward, t)
    if (MascotEffect.Vein in a.effects) drawVein(shape, t)
    if (MascotEffect.DizzyStars in a.effects) drawDizzyStars(shape, t)
    if (MascotEffect.Sparkles in a.effects) drawJoySparkles(shape, t, ink.fill)
}

/** Estrella de choque en el lado por el que llega el golpe ([toward] = de dónde viene). */
private fun DrawScope.drawImpact(shape: MascotShape, toward: Int, t: Float) {
    val side = if (toward < 0) -1f else 1f
    val p = (t / 420f).coerceIn(0f, 1f)
    val s = 0.6f + p * 0.7f
    val alpha = 1f - p * p
    translate(50f + side * 44f, shape.eyes.y - 4f) {
        rotate(p * 30f, Offset.Zero) {
            scale(s, s, Offset.Zero) {
                drawPath(MascotPaths.of(BURST), EFFECT_YELLOW, alpha = alpha)
                drawPath(MascotPaths.of(BURST_CORE), Color.White, alpha = alpha)
            }
        }
    }
}

/** Vena de enfado (💢) que late arriba a la derecha. */
private fun DrawScope.drawVein(shape: MascotShape, t: Float) {
    val pulse = 1f + 0.18f * sin(t / 90f)
    val appear = (t / 160f).coerceIn(0f, 1f)
    translate(shape.cue.x + 2f, shape.cue.y + 4f) {
        scale(pulse * appear, pulse * appear, Offset.Zero) {
            drawPath(MascotPaths.of(VEIN), EFFECT_RED, style = Stroke(3.2f, cap = StrokeCap.Round))
        }
    }
}

/** Tres estrellitas girando en un anillo aplanado sobre la cabeza. */
private fun DrawScope.drawDizzyStars(shape: MascotShape, t: Float) {
    val center = Offset(50f, (shape.halo.center.y - shape.halo.radius).coerceAtLeast(4f) + 2f)
    for (i in 0 until 3) {
        val ang = t / 260f + i * 2f * PI.toFloat() / 3f
        val x = center.x + cos(ang) * 22f
        val y = center.y + sin(ang) * 6f
        val front = sin(ang) > 0f
        translate(x, y) {
            scale(if (front) 0.9f else 0.6f, if (front) 0.9f else 0.6f, Offset.Zero) {
                drawPath(MascotPaths.of(OverlayGlyphs.STAR), EFFECT_YELLOW, alpha = if (front) 1f else 0.6f)
            }
        }
    }
}

/** Destellos que salen de la mascota (alegría). */
private fun DrawScope.drawJoySparkles(shape: MascotShape, t: Float, fill: Color) {
    val spots = listOf(Offset(14f, 26f), Offset(88f, 30f), Offset(92f, 70f), Offset(8f, 64f))
    spots.forEachIndexed { i, o ->
        val local = ((t - i * 120f) % 700f) / 700f
        if (local < 0f) return@forEachIndexed
        val s = sin(local * PI.toFloat()) * 0.9f
        translate(o.x, o.y) {
            rotate(local * 90f, Offset.Zero) {
                scale(s, s, Offset.Zero) { drawPath(MascotPaths.of(OverlayGlyphs.SPARK), if (i % 2 == 0) EFFECT_YELLOW else fill) }
            }
        }
    }
}

private const val BURST = "M0 -14L3.5 -5L13 -8L6.5 0L14 6L4 5.5L2.5 14L-2 6L-11 11L-6.5 2L-14 -3.5L-5 -4.5Z"
private const val BURST_CORE = "M0 -6L1.6 -2L5.6 -3.4L2.8 0L6 2.6L1.7 2.4L1 6L-0.9 2.6L-4.7 4.7L-2.8 0.9L-6 -1.5L-2.1 -1.9Z"
private const val VEIN = "M-6 -2Q-2 -2 -2 -6M2 -6Q2 -2 6 -2M6 2Q2 2 2 6M-2 6Q-2 2 -6 2"
