package dev.potion.ui.mascot

import kotlin.random.Random

/**
 * Blink & glance scheduler for one mascot (PORTING.md §Blink & glance scheduler), ticked with the
 * mascot's clock. Exposes the current blink (start + animation) and look direction (−1, 0, +1).
 */
internal class MascotLife(private val random: Random) {
    private class Timer(val atMs: Long, val action: (Long) -> Unit)

    private var spec: MascotStateSpec? = null
    private var nextBlinkMs = Long.MAX_VALUE
    private var nextGlanceMs = Long.MAX_VALUE
    private val timers = mutableListOf<Timer>()

    private var blinkStartMs = Long.MIN_VALUE
    private var blinkAnim: MascotAnim = MascotAnims.blink

    var look: Int = 0
        private set

    private fun rand(a: Int, b: Int) = a + random.nextFloat() * (b - a)

    /** (Re)enter a state: clear pending blink/glance, look ahead, reschedule. */
    fun enter(state: MascotStateSpec, nowMs: Long) {
        spec = state
        timers.clear()
        look = 0
        blinkStartMs = Long.MIN_VALUE
        val b = state.blink
        val g = state.glance
        nextBlinkMs = if (b != null) nowMs + (rand(b.minMs, b.maxMs) * (0.5f + random.nextFloat() * 0.5f)).toLong() else Long.MAX_VALUE
        nextGlanceMs = if (g != null) nowMs + rand(g.minMs, g.maxMs).toLong() else Long.MAX_VALUE
    }

    /** Clears an ongoing glance (reduced motion switched on). */
    fun stopGlancing() {
        look = 0
        timers.clear()
    }

    fun tick(nowMs: Long, reducedMotion: Boolean) {
        val st = spec ?: return
        runDueTimers(nowMs)
        val b = st.blink
        if (b != null && nowMs >= nextBlinkMs) {
            startBlink(b.anim, nowMs)
            if (random.nextFloat() < b.double) {
                val anim = b.anim
                timers += Timer(nowMs + MascotAnims.blink.durationMs + 110) { startBlink(anim, it) }
            }
            nextBlinkMs = nowMs + rand(b.minMs, b.maxMs).toLong()
        }
        val g = st.glance
        if (g != null && nowMs >= nextGlanceMs) {
            if (!reducedMotion) glance(g, nowMs)
            nextGlanceMs = nowMs + rand(g.minMs, g.maxMs).toLong()
        }
    }

    /** Blink scaleY at [nowMs] (1 = open). */
    fun blinkScaleY(nowMs: Long): Float {
        val local = nowMs - blinkStartMs
        if (blinkStartMs == Long.MIN_VALUE || local < 0 || local > blinkAnim.durationMs + 20) return 1f
        return blinkAnim.sample((local.toFloat() / blinkAnim.durationMs).coerceIn(0f, 1f)).sy
    }

    private fun startBlink(anim: MascotAnim, nowMs: Long) {
        blinkAnim = anim
        blinkStartMs = nowMs
    }

    private fun glance(g: GlanceSpec, nowMs: Long) {
        val dir = if (random.nextFloat() < 0.5f) -1 else 1
        val hold = rand(g.holdMinMs, g.holdMaxMs)
        look = dir
        timers += Timer(nowMs + hold.toLong()) { t ->
            look = 0
            if (random.nextFloat() < 0.3f) { // sometimes check the other side too
                look = -dir
                timers += Timer(t + (hold * 0.7f).toLong()) { look = 0 }
            }
        }
    }

    private fun runDueTimers(nowMs: Long) {
        while (true) {
            val due = timers.filter { it.atMs <= nowMs }
            if (due.isEmpty()) return
            timers.removeAll(due)
            due.sortedBy { it.atMs }.forEach { it.action(it.atMs) }
        }
    }
}
