package dev.potion.ui.mascot

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin

/** Cuánto avanza la cara sobre el cuerpo (viewBox): a más, más se corren los ojos al girar. */
private const val FACE_DEPTH = 30f
/** Al cabecear, la cara sube o baja algo menos que al girar a los lados. */
private const val FACE_DEPTH_Y = 22f
/** Cuánto se aplasta el cuerpo al cabecear del todo. */
private const val PITCH_SQUASH = 0.08f

/**
 * Draws one frame following the web layer tree (PORTING.md §Layer tree), con una capa de acción por fuera:
 * halo → acción [ hop [ bob [ breathe [ body, face ] ], bubbles, cue overlays, badge ], efectos ].
 * Nothing is clipped: overlays may leave the 100×100 box.
 */
internal fun DrawScope.drawMascot(
    shape: MascotShape,
    tier: SizeTier,
    frame: MascotFrame,
    primary: Boolean,
    ring: Color,
    dark: Boolean,
    outfit: MascotOutfit = MascotOutfit.None,
) {
    val m = frame.motion
    val ink = frame.ink
    val a = frame.action
    val pivot = Offset(50f, shape.originY)
    scale(size.width / 100f, size.height / 100f, Offset.Zero) {
        m.overlay(MascotOverlay.Halo).firstOrNull()?.let { drawHalo(shape, tier, it, ink.fill) }
        withXf(a.xf, pivot) {
            withXf(m.hop, pivot) {
                withXf(m.bob, pivot) {
                    withXf(m.breathe, pivot) { drawHead(shape, tier, frame, a.yaw, a.pitch, pivot, outfit) }
                }
                drawBubbles(shape, tier, m.overlay(MascotOverlay.Bubbles), ink.fill)
                drawCueOverlays(shape, tier, m, ink.fill, ring)
                if (primary) drawPrimaryBadge(tier, ring, dark)
            }
            drawEffects(shape, a, ink)
        }
    }
}

/**
 * Cuerpo y cara con la cabeza girada. Giro fingido en 2D, como sobre una bola: el cuerpo apenas se estrecha
 * ([BODY_TURN]) y se aplasta un poco al cabecear; la cara, que va por delante, se corre hacia donde mira
 * (sin) y se aplana (cos), sin salirse nunca del cuerpo. De espaldas (|yaw| > 90°) no se ve la cara.
 */
private fun DrawScope.drawHead(shape: MascotShape, tier: SizeTier, frame: MascotFrame, yawDeg: Float, pitchDeg: Float, pivot: Offset, outfit: MascotOutfit) {
    val yaw = yawDeg * (PI.toFloat() / 180f)
    val pitch = pitchDeg * (PI.toFloat() / 180f)
    val cy = cos(yaw)
    val cp = cos(pitch)
    val narrow = 1f - (1f - abs(cy)) * BODY_TURN
    val squash = 1f - (1f - cp) * PITCH_SQUASH / (1f - cos(PI.toFloat() / 6f))
    val bodySy = squash.coerceIn(0.85f, 1f)
    scale(narrow, bodySy, pivot) { drawBody(shape, tier, frame.ink, frame.motion.satTy) }
    // El sombrero va encima de todo (también de espaldas); apenas se corre al girar porque está en lo alto.
    val drawHat = {
        scale(narrow, bodySy, pivot) {
            drawOutfit(OutfitArt.hat(outfit.hat), OutfitAnchors.hat(shape), dx = sin(yaw) * HAT_SHIFT, dy = sin(pitch) * HAT_SHIFT_Y)
        }
    }
    if (cy <= 0.05f) { drawHat(); return } // de espaldas

    val eyes = frame.eyes
    val eyeCenter = Offset(shape.eyes.x, shape.eyes.y)
    // Tope: el borde de los ojos (con su mirada) no pasa del borde del cuerpo.
    val bodyHalf = shape.halo.radius * BODY_RADIUS * narrow
    val eyeHalf = (shape.eyes.gap / 2f + EyeGlyphs.RX * 1.3f) * shape.eyes.scale * tier.eyeBoost * EYE_SIZE
    val maxX = (bodyHalf - eyeHalf).coerceAtLeast(0f)
    val faceX = (sin(yaw) * FACE_DEPTH + eyes.lookX).coerceIn(-maxX, maxX) - eyes.lookX
    val maxY = shape.halo.radius * 0.45f
    val faceY = (-sin(pitch) * FACE_DEPTH_Y + eyes.lookY).coerceIn(-maxY, maxY) - eyes.lookY
    // La prenda del cuello va por delante, como la cara: se corre y se aplana con ella.
    translate(faceX * NECK_FOLLOW, faceY * NECK_FOLLOW) {
        drawOutfit(OutfitArt.neck(outfit.neck), OutfitAnchors.neck(shape), sx = 0.55f + 0.45f * cy, sy = cp.coerceAtLeast(0.3f))
    }
    translate(faceX, faceY) {
        scale(0.55f + 0.45f * cy, cp.coerceAtLeast(0.3f), eyeCenter) {
            drawEyes(shape, tier, eyes, frame.ink.eye)
            frame.motion.overlay(MascotOverlay.Sweat).firstOrNull()?.let { drawSweat(shape, it, frame.ink.eye) }
        }
    }
    drawHat()
}

/** Cuánto se corre el sombrero al girar la cabeza (poco: está en lo alto) y al cabecear. */
private const val HAT_SHIFT = 5f
private const val HAT_SHIFT_Y = 3f
/** La prenda del cuello acompaña a la cara un poco menos (está más abajo, más cerca del borde). */
private const val NECK_FOLLOW = 0.8f

/** Cuánto se estrecha el cuerpo al girar del todo (0 = nada, 1 = como un disco plano). */
private const val BODY_TURN = 0.35f
/** Radio útil del cuerpo respecto al anillo de atención de la forma. */
private const val BODY_RADIUS = 0.8f
