package dev.potion.ui.mascot

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.drawscope.withTransform

/** Attention ring, drawn behind everything (outside the hop layer). */
internal fun DrawScope.drawHalo(shape: MascotShape, tier: SizeTier, xf: Xf, fill: Color) {
    val h = shape.halo
    scale(xf.sx, xf.sy, h.center) {
        drawCircle(fill, h.radius, h.center, alpha = xf.o, style = Stroke(if (tier.small) 5f else 3f))
    }
}

/** Sweat drop at shape.sweat (inside the breathe layer), eye colour. */
internal fun DrawScope.drawSweat(shape: MascotShape, xf: Xf, eye: Color) {
    translate(shape.sweat.x + xf.tx, shape.sweat.y + xf.ty) {
        drawPath(MascotPaths.of(EyeGlyphs.SWEAT), eye, alpha = xf.o)
    }
}

/** Running bubbles at emit, scaled by the tier's cueScale. */
internal fun DrawScope.drawBubbles(shape: MascotShape, tier: SizeTier, bubbles: List<Xf>, fill: Color) {
    if (bubbles.isEmpty()) return
    inGroup(shape.emit, tier.cueScale) {
        bubbles.forEachIndexed { i, xf ->
            val (c, r) = OverlayGlyphs.bubbles[i]
            drawCircle(fill, r * xf.sx, Offset(c.x + xf.tx, c.y + xf.ty), alpha = xf.o)
        }
    }
}

/** Everything at cue: waiting dots, sparkles and the "!" badge, in markup order. */
internal fun DrawScope.drawCueOverlays(shape: MascotShape, tier: SizeTier, motion: MotionSample, fill: Color, ring: Color) {
    val dots = motion.overlay(MascotOverlay.Dots)
    val sparks = motion.overlay(MascotOverlay.Sparkles)
    val alert = motion.overlay(MascotOverlay.Alert).firstOrNull()
    if (dots.isEmpty() && sparks.isEmpty() && alert == null) return
    inGroup(shape.cue, tier.cueScale) {
        dots.forEachIndexed { i, xf ->
            drawCircle(fill, OverlayGlyphs.DOT_R * xf.sx, OverlayGlyphs.dots[i], alpha = xf.o)
        }
        sparks.getOrNull(0)?.let { drawSpark(it, fill) }
        sparks.getOrNull(1)?.let { xf ->
            inGroup(OverlayGlyphs.spark2Offset, OverlayGlyphs.SPARK2_SCALE) { drawSpark(xf, fill) }
        }
        alert?.let { xf ->
            withXf(xf.withOpacity(1f), Offset.Zero) {
                withGroupAlpha(xf.o, Rect(Offset.Zero, 20f)) { drawAlertBadge(ring) }
            }
        }
    }
}

private fun DrawScope.drawSpark(xf: Xf, fill: Color) {
    if (xf.o <= 0f || xf.sx == 0f) return
    withXf(xf, Offset.Zero) { drawPath(MascotPaths.of(OverlayGlyphs.SPARK), fill, alpha = xf.o) }
}

/** `<g transform="translate(at) scale(s)">`. */
internal inline fun DrawScope.inGroup(at: Offset, s: Float, crossinline block: DrawScope.() -> Unit) {
    withTransform({
        translate(at.x, at.y)
        scale(s, s, Offset.Zero)
    }) { block() }
}
