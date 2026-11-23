package dev.potion.ui.mascot

import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.translate

private const val SHINE_ALPHA = 0.3f

/** Body silhouette, satellite part (own bob) and glass shine, in viewBox units. */
internal fun DrawScope.drawBody(shape: MascotShape, tier: SizeTier, ink: MascotInk, satTy: Float) {
    drawPath(MascotPaths.of(shape.body), ink.body)
    shape.satellite?.let { sat ->
        translate(0f, satTy) { drawPath(MascotPaths.of(sat), ink.body) }
    }
    if (!tier.shine) return
    when (val shine = shape.shine) {
        is MascotShine.Stroke -> drawPath(
            MascotPaths.of(shine.d), ink.eye, alpha = SHINE_ALPHA,
            style = Stroke(width = shine.width, cap = StrokeCap.Round),
        )
        is MascotShine.Fill -> drawPath(MascotPaths.of(shine.d), ink.eye, alpha = SHINE_ALPHA)
    }
}
