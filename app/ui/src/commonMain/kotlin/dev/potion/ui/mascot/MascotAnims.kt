package dev.potion.ui.mascot

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.Easing

/* Animation keyframes, ported from SPEC.ease and SPEC.anims (generated from the SPEC, not hand-copied). */

internal enum class Ease(val easing: Easing) {
    InOut(CubicBezierEasing(0.45f, 0f, 0.55f, 1f)),
    Out(CubicBezierEasing(0.22f, 0.8f, 0.3f, 1f)),
    In(CubicBezierEasing(0.55f, 0f, 0.85f, 0.35f)),
    BackOut(CubicBezierEasing(0.34f, 1.56f, 0.64f, 1f)),
    Linear(CubicBezierEasing(0f, 0f, 1f, 1f)),
}

/** CSS transition curves used by the web engine for eye pose / glance (.3,.7,.4,1) and `ease` (fades, fill). */
internal object TransitionEase {
    val settle: Easing = CubicBezierEasing(0.3f, 0.7f, 0.4f, 1f)
    val css: Easing = CubicBezierEasing(0.25f, 0.1f, 0.25f, 1f)
}

/** Which size-tier amplitude scales an animation: `amp` (idle/working) or `ampA` (attention/one-shots). */
internal enum class MascotAmp { Idle, Attention }

/**
 * A keyframe at [t] (0..1). Unspecified transform fields are identity; [o] = null means the animation
 * doesn't touch opacity. [ease] overrides the animation's easing for the segment that starts here.
 */
internal data class Keyframe(
    val t: Float,
    val tx: Float = 0f,
    val ty: Float = 0f,
    val r: Float = 0f,
    val sx: Float = 1f,
    val sy: Float = 1f,
    val o: Float? = null,
    val ease: Ease? = null,
    val yaw: Float = 0f,
    val pitch: Float = 0f,
)

internal class MascotAnim(
    val name: String,
    val durationMs: Int,
    val ease: Ease,
    val loop: Boolean,
    val amp: MascotAmp?,
    vararg frames: Keyframe,
) {
    val frames: List<Keyframe> = frames.toList()
    val touchesOpacity: Boolean = frames.any { it.o != null }
    val touchesTransform: Boolean = frames.any { it.tx != 0f || it.ty != 0f || it.r != 0f || it.sx != 1f || it.sy != 1f || it.yaw != 0f || it.pitch != 0f }
}

/** Keyframe builder mirroring the SPEC notation: `s` sets both scales. */
internal fun f(
    t: Float, tx: Float = 0f, ty: Float = 0f, r: Float = 0f,
    sx: Float? = null, sy: Float? = null, s: Float? = null, o: Float? = null, ease: Ease? = null, yaw: Float = 0f, pitch: Float = 0f,
) = Keyframe(t, tx, ty, r, sx ?: s ?: 1f, sy ?: s ?: 1f, o, ease, yaw, pitch)

internal object MascotAnims {
    val bob = MascotAnim("bob", 3400, Ease.InOut, loop = true, amp = MascotAmp.Idle,
        f(0f, ty = 0f), f(0.5f, ty = -2.4f), f(1f, ty = 0f))
    val breathe = MascotAnim("breathe", 4200, Ease.InOut, loop = true, amp = MascotAmp.Idle,
        f(0f, sx = 1f, sy = 1f), f(0.5f, sx = 0.985f, sy = 1.03f), f(1f, sx = 1f, sy = 1f))
    val sway = MascotAnim("sway", 5600, Ease.InOut, loop = true, amp = MascotAmp.Idle,
        f(0f, r = -3f), f(0.5f, r = 3f), f(1f, r = -3f))
    /** Giro en profundidad: mira un poco a un lado y a otro (de pie). */
    val turn = MascotAnim("turn", 6800, Ease.InOut, loop = true, amp = MascotAmp.Idle,
        f(0f, yaw = -14f), f(0.5f, yaw = 14f), f(1f, yaw = -14f))
    /** Vuelta hacia la izquierda, a su chat, con un vaivén leve. */
    val turnLeft = MascotAnim("turnLeft", 5200, Ease.InOut, loop = true, amp = MascotAmp.Idle,
        f(0f, yaw = -30f), f(0.5f, yaw = -20f), f(1f, yaw = -30f))
    /** Dormida: apenas gira. */
    val turnDoze = MascotAnim("turnDoze", 9000, Ease.InOut, loop = true, amp = MascotAmp.Idle,
        f(0f, yaw = -7f), f(0.5f, yaw = 7f), f(1f, yaw = -7f))
    val doze = MascotAnim("doze", 5600, Ease.InOut, loop = true, amp = MascotAmp.Idle,
        f(0f, sx = 1f, sy = 1f), f(0.5f, sx = 1.02f, sy = 0.97f), f(1f, sx = 1f, sy = 1f))
    val busyBob = MascotAnim("busyBob", 820, Ease.InOut, loop = true, amp = MascotAmp.Idle,
        f(0f, ty = 0f), f(0.5f, ty = -3.2f), f(1f, ty = 0f))
    val busySquash = MascotAnim("busySquash", 820, Ease.InOut, loop = true, amp = MascotAmp.Idle,
        f(0f, sx = 1.03f, sy = 0.965f), f(0.5f, sx = 0.985f, sy = 1.025f), f(1f, sx = 1.03f, sy = 0.965f))
    val attnHop = MascotAnim("attnHop", 1800, Ease.InOut, loop = true, amp = MascotAmp.Attention,
        f(0f, ty = 0f, ease = Ease.Out), f(0.1f, ty = -9f, ease = Ease.In), f(0.2f, ty = 0f, ease = Ease.Out), f(0.28f, ty = -4.5f, ease = Ease.In), f(0.36f, ty = 0f), f(1f, ty = 0f))
    val attnSquash = MascotAnim("attnSquash", 1800, Ease.InOut, loop = true, amp = MascotAmp.Attention,
        f(0f, sx = 1f, sy = 1f), f(0.1f, sx = 0.95f, sy = 1.06f), f(0.2f, sx = 1.08f, sy = 0.92f), f(0.24f, sx = 1f, sy = 1f), f(0.28f, sx = 0.98f, sy = 1.03f), f(0.36f, sx = 1.05f, sy = 0.95f), f(0.42f, sx = 1f, sy = 1f), f(1f, sx = 1f, sy = 1f))
    val shake = MascotAnim("shake", 560, Ease.InOut, loop = false, amp = MascotAmp.Attention,
        f(0f, tx = 0f), f(0.14f, tx = -4.5f), f(0.3f, tx = 4.5f), f(0.46f, tx = -3.5f), f(0.62f, tx = 2.5f), f(0.8f, tx = -1.2f), f(1f, tx = 0f))
    val hop = MascotAnim("hop", 760, Ease.InOut, loop = false, amp = MascotAmp.Attention,
        f(0f, ty = 0f), f(0.12f, ty = 0f, ease = Ease.Out), f(0.42f, ty = -12f, ease = Ease.In), f(0.7f, ty = 0f, ease = Ease.Out), f(0.84f, ty = -2.5f, ease = Ease.In), f(1f, ty = 0f))
    val hopSquash = MascotAnim("hopSquash", 760, Ease.InOut, loop = false, amp = MascotAmp.Attention,
        f(0f, sx = 1f, sy = 1f), f(0.12f, sx = 1.09f, sy = 0.9f), f(0.3f, sx = 0.94f, sy = 1.08f), f(0.6f, sx = 1f, sy = 1f), f(0.72f, sx = 1.08f, sy = 0.91f), f(0.86f, sx = 0.98f, sy = 1.02f), f(1f, sx = 1f, sy = 1f))
    val blink = MascotAnim("blink", 150, Ease.InOut, loop = false, amp = null,
        f(0f, sy = 1f), f(0.45f, sy = 0.08f), f(0.6f, sy = 0.08f), f(1f, sy = 1f))
    val blinkSlow = MascotAnim("blinkSlow", 440, Ease.InOut, loop = false, amp = null,
        f(0f, sy = 1f), f(0.35f, sy = 0.06f), f(0.65f, sy = 0.06f), f(1f, sy = 1f))
    val sat = MascotAnim("sat", 2600, Ease.InOut, loop = true, amp = MascotAmp.Idle,
        f(0f, ty = 0f), f(0.5f, ty = -3.5f), f(1f, ty = 0f))
    val halo = MascotAnim("halo", 1800, Ease.Out, loop = true, amp = null,
        f(0f, s = 0.82f, o = 0.55f), f(0.7f, s = 1.16f, o = 0f), f(1f, s = 1.16f, o = 0f))
    val rise = MascotAnim("rise", 1500, Ease.Out, loop = true, amp = null,
        f(0f, ty = 0f, s = 0.3f, o = 0f), f(0.15f, ty = -2f, s = 1f, o = 0.9f), f(0.6f, tx = 1.5f, ty = -12f, s = 0.9f, o = 0.7f), f(1f, tx = -1f, ty = -22f, s = 0.6f, o = 0f))
    val dot = MascotAnim("dot", 1200, Ease.InOut, loop = true, amp = null,
        f(0f, s = 0.8f, o = 0.25f), f(0.3f, s = 1.1f, o = 1f), f(0.6f, s = 0.8f, o = 0.25f), f(1f, s = 0.8f, o = 0.25f))
    val pop = MascotAnim("pop", 380, Ease.BackOut, loop = false, amp = null,
        f(0f, s = 0f, o = 0f), f(1f, s = 1f, o = 1f))
    val pulse = MascotAnim("pulse", 1800, Ease.InOut, loop = true, amp = null,
        f(0f, s = 1f), f(0.1f, s = 1.18f), f(0.2f, s = 1f), f(0.28f, s = 1.1f), f(0.36f, s = 1f), f(1f, s = 1f))
    val sweat = MascotAnim("sweat", 2400, Ease.InOut, loop = true, amp = null,
        f(0f, ty = -2f, o = 0f), f(0.2f, ty = 0f, o = 0.95f), f(0.8f, ty = 5f, o = 0.9f), f(1f, ty = 7f, o = 0f))
    val spark = MascotAnim("spark", 900, Ease.Out, loop = false, amp = null,
        f(0f, r = 0f, s = 0f, o = 1f), f(0.45f, r = 45f, s = 1.1f, o = 1f), f(1f, r = 90f, s = 0f, o = 0f))

    // --- Activity animations (docs/features/mascotas-animadas.md, a la par con GPUI anims.rs) ---

    val thinkSway = MascotAnim("thinkSway", 3600, Ease.InOut, loop = true, amp = MascotAmp.Idle,
        f(0f, r = 4.5f, ty = 0f), f(0.5f, r = 7.5f, ty = -1.8f), f(1f, r = 4.5f, ty = 0f))
    val thinkTurn = MascotAnim("thinkTurn", 4600, Ease.InOut, loop = true, amp = MascotAmp.Idle,
        f(0f, yaw = 10f, pitch = 8f), f(0.5f, yaw = 18f, pitch = 12f), f(1f, yaw = 10f, pitch = 8f))
    val writeNod = MascotAnim("writeNod", 950, Ease.InOut, loop = true, amp = MascotAmp.Idle,
        f(0f, ty = 0f, pitch = -8f), f(0.5f, ty = -1.8f, pitch = -14f), f(1f, ty = 0f, pitch = -8f))
    val scanTurn = MascotAnim("scanTurn", 1700, Ease.InOut, loop = true, amp = MascotAmp.Idle,
        f(0f, yaw = -18f, pitch = -6f), f(0.5f, yaw = 18f, pitch = -6f), f(1f, yaw = -18f, pitch = -6f))
    val typeBob = MascotAnim("typeBob", 420, Ease.InOut, loop = true, amp = MascotAmp.Idle,
        f(0f, ty = 0f, pitch = -10f), f(0.5f, ty = -2.8f, pitch = -15f), f(1f, ty = 0f, pitch = -10f))
    val typeSquash = MascotAnim("typeSquash", 420, Ease.InOut, loop = true, amp = MascotAmp.Idle,
        f(0f, sx = 1.035f, sy = 0.96f), f(0.5f, sx = 0.98f, sy = 1.03f), f(1f, sx = 1.035f, sy = 0.96f))
}
