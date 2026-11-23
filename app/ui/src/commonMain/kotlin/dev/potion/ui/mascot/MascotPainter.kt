package dev.potion.ui.mascot

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/** Cuánto avanza la cara sobre el cuerpo (viewBox): a más, más se corren los ojos al girar. */
private const val FACE_DEPTH = 30f

/**
 * Draws one frame following the web layer tree (PORTING.md §Layer tree):
 * halo → hop [ bob [ breathe [ body, eyes, sweat ] ], bubbles, cue overlays, primary badge ].
 * Nothing is clipped: overlays may leave the 100×100 box.
 */
internal fun DrawScope.drawMascot(
    shape: MascotShape,
    tier: SizeTier,
    frame: MascotFrame,
    primary: Boolean,
    ring: Color,
    dark: Boolean,
) {
    val m = frame.motion
    val ink = frame.ink
    val pivot = Offset(50f, shape.originY)
    scale(size.width / 100f, size.height / 100f, Offset.Zero) {
        m.overlay(MascotOverlay.Halo).firstOrNull()?.let { drawHalo(shape, tier, it, ink.fill) }
        withXf(m.hop, pivot) {
            withXf(m.bob, pivot) {
                withXf(m.breathe, pivot) {
                    // Giro en profundidad fingido: el cuerpo se estrecha (cos) y la cara, que va por delante, se corre hacia donde mira (sin).
                    val rad = m.yaw * (PI.toFloat() / 180f)
                    val narrow = cos(rad)
                    scale(narrow, 1f, pivot) { drawBody(shape, tier, ink, m.satTy) }
                    translate(sin(rad) * FACE_DEPTH, 0f) {
                        scale(narrow, 1f, pivot) {
                            drawEyes(shape, tier, frame.eyes, ink.eye)
                            m.overlay(MascotOverlay.Sweat).firstOrNull()?.let { drawSweat(shape, it, ink.eye) }
                        }
                    }
                }
            }
            drawBubbles(shape, tier, m.overlay(MascotOverlay.Bubbles), ink.fill)
            drawCueOverlays(shape, tier, m, ink.fill, ring)
            if (primary) drawPrimaryBadge(tier, ring, dark)
        }
    }
}
