package dev.potion.ui.mascot

import androidx.compose.animation.core.Easing
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp

/**
 * A retargetable value on the mascot's own clock, the equivalent of a CSS `transition`: retargeting starts
 * from wherever the value currently is. [snap] (reduced motion, first frame) jumps straight to the target.
 */
internal class Tween<T>(
    private val durationMs: Int,
    private val easing: Easing,
    initial: T,
    private val mix: (T, T, Float) -> T,
) {
    private var from = initial
    private var to = initial
    private var startMs = 0L

    fun retarget(target: T, nowMs: Long, snap: Boolean = false) {
        if (target == to && !snap) return
        from = if (snap) target else valueAt(nowMs)
        to = target
        startMs = nowMs
    }

    fun valueAt(nowMs: Long): T {
        if (from == to) return to
        val p = ((nowMs - startMs).toFloat() / durationMs).coerceIn(0f, 1f)
        if (p >= 1f) {
            from = to
            return to
        }
        return mix(from, to, easing.transform(p))
    }
}

internal fun floatTween(durationMs: Int, easing: Easing, initial: Float) =
    Tween(durationMs, easing, initial) { a, b, t -> a + (b - a) * t }

internal fun colorTween(durationMs: Int, easing: Easing, initial: Color) =
    Tween(durationMs, easing, initial) { a, b, t -> lerp(a, b, t) }

internal fun poseTween(durationMs: Int, easing: Easing, initial: EyePose) =
    Tween(durationMs, easing, initial) { a, b, t ->
        EyePose(a.ty + (b.ty - a.ty) * t, a.sx + (b.sx - a.sx) * t, a.sy + (b.sy - a.sy) * t, a.tx + (b.tx - a.tx) * t)
    }
