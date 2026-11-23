package dev.potion.ui.mascot

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.drawscope.withTransform

/**
 * Eye layers: look (glance) → eye pair (placement × eye boost) → open eyes under pose + blink,
 * closed / happy / error strokes cross-faded by [EyeFrame.alpha].
 */
internal fun DrawScope.drawEyes(shape: MascotShape, tier: SizeTier, eyes: EyeFrame, color: Color) {
    val e = shape.eyes
    val es = e.scale * tier.eyeBoost
    val g = e.gap / 2f
    val stroke = Stroke(EyeGlyphs.STROKE * tier.strokeBoost, cap = StrokeCap.Round, join = StrokeJoin.Round)
    val groupAlpha = eyes.groupAlpha

    withTransform({
        translate(eyes.lookX + e.x, e.y)
        scale(es, es, Offset.Zero)
    }) {
        val open = eyes.alpha.getValue(MascotEyes.Open) * groupAlpha
        if (open > 0f) {
            val pose = eyes.pose
            withTransform({
                translate(pose.tx, pose.ty)
                scale(pose.sx, pose.sy * eyes.blinkSy, Offset.Zero)
            }) {
                for (cx in floatArrayOf(-g, g)) {
                    drawOval(
                        color, alpha = open,
                        topLeft = Offset(cx - EyeGlyphs.RX, -EyeGlyphs.RY),
                        size = Size(EyeGlyphs.RX * 2, EyeGlyphs.RY * 2),
                    )
                }
            }
        }
        fun strokes(variant: MascotEyes, left: String, right: String) {
            val a = eyes.alpha.getValue(variant) * groupAlpha
            if (a <= 0f) return
            translate(-g, 0f) { drawPath(MascotPaths.of(left), color, alpha = a, style = stroke) }
            translate(g, 0f) { drawPath(MascotPaths.of(right), color, alpha = a, style = stroke) }
        }
        strokes(MascotEyes.Closed, EyeGlyphs.CLOSED, EyeGlyphs.CLOSED)
        strokes(MascotEyes.Happy, EyeGlyphs.HAPPY, EyeGlyphs.HAPPY)
        strokes(MascotEyes.Error, EyeGlyphs.ERROR_L, EyeGlyphs.ERROR_R)
    }
}
