package dev.potion.ui.mascot

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathOperation
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate

/** Dónde se apoya un accesorio sobre una forma: centro (viewBox) y escala del dibujo de [OutfitArt]. */
internal data class OutfitAnchor(val at: Offset, val scale: Float)

/**
 * Calcula, una vez por forma, dónde va el sombrero y dónde la prenda del cuello, midiendo el ancho real del
 * cuerpo fila a fila (intersección del trazo con una franja). Así sirve para las 18 formas sin datos a mano.
 */
internal object OutfitAnchors {
    private const val HAT_FIT_WIDTH = 34f
    private const val HAT_SCAN = 16f
    private const val HAT_MIN = 32f
    private const val HAT_MAX = 56f
    /** El ala nunca baja tanto que tape los ojos. */
    private const val HAT_EYE_CLEARANCE = 17f
    private const val NECK_BELOW_EYES = 15f

    private val hats = HashMap<String, OutfitAnchor>()
    private val necks = HashMap<String, OutfitAnchor>()

    fun hat(shape: MascotShape): OutfitAnchor = hats.getOrPut(shape.id) {
        val body = MascotPaths.of(shape.body)
        val top = body.getBounds().top
        val limit = minOf(top + HAT_SCAN, shape.eyes.y - HAT_EYE_CLEARANCE)
        var best: Pair<Float, ClosedFloatingPointRange<Float>>? = null
        var y = top + 0.5f
        while (y <= limit) {
            val row = row(body, y)
            if (row != null) {
                if (best == null || row.width() > best.second.width()) best = y to row
                if (row.width() >= HAT_FIT_WIDTH) break
            }
            y += 0.5f
        }
        val (by, span) = best ?: (top to 45f..55f)
        val w = (span.width() * 1.3f).coerceIn(HAT_MIN, HAT_MAX)
        OutfitAnchor(Offset((span.start + span.endInclusive) / 2f, by + 1f), w / OutfitArt.WIDTH)
    }

    fun neck(shape: MascotShape): OutfitAnchor = necks.getOrPut(shape.id) {
        val body = MascotPaths.of(shape.body)
        val y = shape.eyes.y + NECK_BELOW_EYES * shape.eyes.scale
        val span = row(body, y) ?: ((shape.eyes.x - 20f)..(shape.eyes.x + 20f))
        OutfitAnchor(Offset((span.start + span.endInclusive) / 2f, y), (span.width() * 0.95f / OutfitArt.WIDTH).coerceIn(0.5f, 1.1f))
    }

    /** Tramo horizontal del cuerpo a la altura [y], o null si a esa altura no hay cuerpo. */
    private fun row(body: Path, y: Float): ClosedFloatingPointRange<Float>? {
        val band = Path().apply { addRect(androidx.compose.ui.geometry.Rect(-10f, y - 0.25f, 110f, y + 0.25f)) }
        val hit = Path().apply { op(body, band, PathOperation.Intersect) }
        if (hit.isEmpty) return null
        val b = hit.getBounds()
        return b.left..b.right
    }

    private fun ClosedFloatingPointRange<Float>.width() = endInclusive - start
}

/** Pinta las capas de un accesorio en [anchor], con [sx]/[sy] extra (giro de cabeza). */
internal fun DrawScope.drawOutfit(layers: List<OutfitLayer>, anchor: OutfitAnchor, sx: Float = 1f, sy: Float = 1f, dx: Float = 0f, dy: Float = 0f) {
    if (layers.isEmpty()) return
    translate(anchor.at.x + dx, anchor.at.y + dy) {
        scale(anchor.scale * sx, anchor.scale * sy, Offset.Zero) {
            layers.forEach { l ->
                val p = MascotPaths.of(l.d)
                if (l.stroke > 0f) drawPath(p, l.color, style = Stroke(l.stroke, cap = StrokeCap.Round, join = StrokeJoin.Round))
                else drawPath(p, l.color)
            }
        }
    }
}
