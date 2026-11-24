package dev.potion.ui.mascot

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.drawscope.withTransform
import kotlin.math.PI
import kotlin.math.tan

/**
 * Eye layers: mirada (lookX/lookY) → eye pair (placement × eye boost) → pose → each eye: the oval cut by
 * its lids (ver [EyeSpec]) and blinking, with the glyphs (‿ ^ > < X) cross-faded on top.
 */
internal fun DrawScope.drawEyes(shape: MascotShape, tier: SizeTier, eyes: EyeFrame, color: Color) {
    val e = shape.eyes
    val es = e.scale * tier.eyeBoost * EYE_SIZE
    val g = e.gap / 2f
    val stroke = Stroke(EyeGlyphs.STROKE * tier.strokeBoost, cap = StrokeCap.Round, join = StrokeJoin.Round)
    val pose = eyes.pose

    withTransform({
        translate(eyes.lookX + e.x, e.y + eyes.lookY)
        scale(es, es, Offset.Zero)
        translate(pose.tx, pose.ty + eyes.dy)
        scale(pose.sx, pose.sy, Offset.Zero)
    }) {
        drawEye(eyes.left, cx = -g, inner = 1f, blinkSy = eyes.blinkSy, group = eyes.groupAlpha, color, stroke, left = true)
        drawEye(eyes.right, cx = g, inner = -1f, blinkSy = eyes.blinkSy, group = eyes.groupAlpha, color, stroke, left = false)
    }
}

/** Ojos algo más grandes que en el motor web, para que se lean las expresiones (enfado, pena…). */
internal const val EYE_SIZE = 1.3f

/** Un ojo centrado en ([cx], 0). [inner]: hacia dónde queda la nariz (+1 para el izquierdo). */
private fun DrawScope.drawEye(
    eye: EyeDraw, cx: Float, inner: Float, blinkSy: Float, group: Float, color: Color, stroke: Stroke, left: Boolean,
) {
    val s = eye.spec
    translate(cx, 0f) {
        scale(s.scale, s.scale, Offset.Zero) {
            val oval = (eye.alpha[null] ?: 0f) * group
            if (oval > 0f) {
                scale(1f, blinkSy, Offset.Zero) {
                    clipPath(lidClip(s, inner)) {
                        drawOval(
                            color, alpha = oval,
                            topLeft = Offset(-EyeGlyphs.RX, -EyeGlyphs.RY),
                            size = Size(EyeGlyphs.RX * 2, EyeGlyphs.RY * 2),
                        )
                    }
                }
            }
            fun glyph(kind: EyeGlyph, d: String) {
                val a = (eye.alpha[kind] ?: 0f) * group
                if (a > 0f) drawPath(MascotPaths.of(d), color, alpha = a, style = stroke)
            }
            glyph(EyeGlyph.Closed, EyeGlyphs.CLOSED)
            glyph(EyeGlyph.Happy, EyeGlyphs.HAPPY)
            glyph(EyeGlyph.Squeezed, if (left) EyeGlyphs.ERROR_L else EyeGlyphs.ERROR_R)
            glyph(EyeGlyph.Cross, EyeGlyphs.CROSS)
        }
    }
}

/**
 * Zona visible del óvalo: por debajo del párpado de arriba (una recta que baja [EyeSpec.lid] del alto
 * e inclinada [EyeSpec.tilt] grados hacia la nariz) y por encima del de abajo ([EyeSpec.bottom]).
 */
internal fun lidClip(s: EyeSpec, inner: Float): Path {
    val h = EyeGlyphs.RY * 2
    val w = EyeGlyphs.RX * 3
    val top = -EyeGlyphs.RY + h * s.lid
    val slope = tan(s.tilt * PI.toFloat() / 180f) * inner
    val bottom = EyeGlyphs.RY - h * s.bottom
    return Path().apply {
        moveTo(-w, top - slope * w)
        lineTo(w, top + slope * w)
        lineTo(w, bottom)
        lineTo(-w, bottom)
        close()
    }
}
