package dev.potion.ui.mascot

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale

/** A badge disc: fill plus a ring in the surface colour behind the avatar (SVG: fill, then stroke). */
private fun DrawScope.drawBadgeDisc(fill: Color, ring: Color) {
    drawCircle(fill, OverlayGlyphs.BADGE_R, Offset.Zero)
    drawCircle(ring, OverlayGlyphs.BADGE_R, Offset.Zero, style = Stroke(OverlayGlyphs.BADGE_RING))
}

/** "!" badge centred at (0, 0). */
internal fun DrawScope.drawAlertBadge(ring: Color) {
    drawBadgeDisc(MascotUiColors.alert, ring)
    drawLine(
        MascotUiColors.alertInk, Offset(0f, -6f), Offset(0f, 1f),
        strokeWidth = OverlayGlyphs.BANG_STROKE, cap = StrokeCap.Round,
    )
    drawCircle(MascotUiColors.alertInk, OverlayGlyphs.BANG_DOT_R, Offset(0f, 6f))
}

/** Coordinator star badge at (83, 84). */
internal fun DrawScope.drawPrimaryBadge(tier: SizeTier, ring: Color, dark: Boolean) {
    inGroup(OverlayGlyphs.primaryBadge, tier.badgeScale) {
        drawBadgeDisc(MascotUiColors.badge(dark), ring)
        scale(OverlayGlyphs.STAR_SCALE, Offset.Zero) {
            drawPath(MascotPaths.of(OverlayGlyphs.STAR), MascotUiColors.star)
        }
    }
}
