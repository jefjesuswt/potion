package dev.potion.ui.mascot

/**
 * A sampled transform + opacity (viewBox units, degrees). Same composition as the web engine's
 * `translate() rotate() scale()` about a pivot.
 */
internal data class Xf(
    val tx: Float = 0f,
    val ty: Float = 0f,
    val r: Float = 0f,
    val sx: Float = 1f,
    val sy: Float = 1f,
    val o: Float = 1f,
    /** Giro sobre su eje vertical (grados): de frente = 0, negativo = mira a la izquierda. */
    val yaw: Float = 0f,
    /** Cabeceo (grados): positivo = mira arriba, negativo = abajo. */
    val pitch: Float = 0f,
) {
    fun withOpacity(o: Float) = copy(o = o)

    companion object {
        val Identity = Xf()
    }
}

/** Samples [anim] at progress [t] (0..1), per-segment easing, scaled by amplitude [amp] (CSS `calc(v * amp)`). */
internal fun MascotAnim.sample(t: Float, amp: Float = 1f): Xf {
    val fs = frames
    var i = 0
    while (i < fs.size - 2 && t > fs[i + 1].t) i++
    val a = fs[i]
    val b = fs[i + 1]
    val span = b.t - a.t
    val p = if (span <= 0f) 1f else ((t - a.t) / span).coerceIn(0f, 1f)
    val e = (a.ease ?: ease).easing.transform(p)
    fun mix(x: Float, y: Float) = x + (y - x) * e
    fun len(v: Float) = v * amp
    fun sc(v: Float) = 1f + (v - 1f) * amp
    return Xf(
        tx = len(mix(a.tx, b.tx)),
        ty = len(mix(a.ty, b.ty)),
        r = len(mix(a.r, b.r)),
        sx = sc(mix(a.sx, b.sx)),
        sy = sc(mix(a.sy, b.sy)),
        o = if (a.o != null && b.o != null) mix(a.o, b.o) else 1f,
        yaw = len(mix(a.yaw, b.yaw)),
        pitch = len(mix(a.pitch, b.pitch)),
    )
}

/** Per-instance desync: loops run at [tempo] × duration and start at −[phase] × duration. */
internal data class Desync(val tempo: Float, val phase: Float)

/**
 * One animation as used by a layer or overlay: `"name"` (loops phased) or `"name@ms"` ([delayMs], no phase).
 * CSS semantics: loops use fill-mode `none` (inactive before their delay), one-shots `both`.
 */
internal data class Play(val anim: MascotAnim, val delayMs: Int = 0) {
    private val phased get() = anim.loop && delayMs == 0

    /** Returns the sample at [elapsedMs] since the state was entered, or null while the animation isn't applied. */
    fun sampleAt(elapsedMs: Float, clock: Desync, amp: Float, staggerMs: Float = 0f): Xf? {
        if (anim.loop) {
            val dur = anim.durationMs * clock.tempo
            val delay = if (phased) staggerMs - dur * clock.phase else delayMs + staggerMs
            val local = elapsedMs - delay
            if (local < 0f) return null
            return anim.sample((local % dur) / dur, amp)
        }
        val local = elapsedMs - (delayMs + staggerMs)
        return anim.sample((local / anim.durationMs).coerceIn(0f, 1f), amp)
    }
}

internal fun MascotAnim.at(delayMs: Int = 0) = Play(this, delayMs)

/**
 * Samples a stack of animations on one element. Like CSS, the last *active* animation in the list wins,
 * separately for transform and opacity; untouched properties keep [base].
 */
internal fun List<Play>.sampleStack(
    elapsedMs: Float,
    clock: Desync,
    ampOf: (MascotAmp?) -> Float,
    base: Xf = Xf.Identity,
    staggerMs: Float = 0f,
): Xf {
    var transform: Xf? = null
    var opacity: Float? = null
    for (play in this) {
        val s = play.sampleAt(elapsedMs, clock, ampOf(play.anim.amp), staggerMs) ?: continue
        if (play.anim.touchesTransform) transform = s
        if (play.anim.touchesOpacity) opacity = s.o
    }
    return (transform ?: base).withOpacity(opacity ?: base.o)
}
