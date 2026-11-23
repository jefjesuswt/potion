package dev.potion.ui.mascot

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.withTransform

/** Applies [xf] like the web's `translate() rotate() scale()` with `transform-origin` at [pivot]. */
internal inline fun DrawScope.withXf(xf: Xf, pivot: Offset, crossinline block: DrawScope.() -> Unit) {
    if (xf.tx == 0f && xf.ty == 0f && xf.r == 0f && xf.sx == 1f && xf.sy == 1f) {
        block()
        return
    }
    withTransform({
        translate(xf.tx, xf.ty)
        if (xf.r != 0f) rotate(xf.r, pivot)
        scale(xf.sx, xf.sy, pivot)
    }) { block() }
}

/** Group opacity (SVG `<g opacity>`): composites [block] once at [alpha] so overlapping parts don't show through. */
internal inline fun DrawScope.withGroupAlpha(alpha: Float, bounds: Rect, crossinline block: DrawScope.() -> Unit) {
    if (alpha <= 0f) return
    if (alpha >= 1f) {
        block()
        return
    }
    val canvas = drawContext.canvas
    canvas.saveLayer(bounds, Paint().apply { this.alpha = alpha })
    block()
    canvas.restore()
}
