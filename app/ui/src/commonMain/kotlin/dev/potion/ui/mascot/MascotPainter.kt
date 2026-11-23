package dev.potion.ui.mascot

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.scale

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
                    drawBody(shape, tier, ink, m.satTy)
                    drawEyes(shape, tier, frame.eyes, ink.eye)
                    m.overlay(MascotOverlay.Sweat).firstOrNull()?.let { drawSweat(shape, it, ink.eye) }
                }
            }
            drawBubbles(shape, tier, m.overlay(MascotOverlay.Bubbles), ink.fill)
            drawCueOverlays(shape, tier, m, ink.fill, ring)
            if (primary) drawPrimaryBadge(tier, ring, dark)
        }
    }
}
