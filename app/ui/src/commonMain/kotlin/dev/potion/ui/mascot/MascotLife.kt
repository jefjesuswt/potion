package dev.potion.ui.mascot

import kotlin.random.Random

/**
 * Blink & glance scheduler for one mascot (PORTING.md §Blink & glance scheduler), ticked with the
 * mascot's clock. Exposes the current blink, where it looks ([lookX], [lookY], −1..1: la mirada va en 2D
 * y la cabeza la acompaña) and, in calm states, an occasional fidget ([takeFidget]).
 */
internal class MascotLife(private val random: Random) {
    private class Timer(val atMs: Long, val action: (Long) -> Unit)

    private var spec: MascotStateSpec? = null
    private var nextBlinkMs = Long.MAX_VALUE
    private var nextGlanceMs = Long.MAX_VALUE
    private val timers = mutableListOf<Timer>()

    private var blinkStartMs = Long.MIN_VALUE
    private var blinkAnim: MascotAnim = MascotAnims.blink

    var lookX: Float = 0f
        private set
    var lookY: Float = 0f
        private set

    private var nextFidgetMs = Long.MAX_VALUE
    private var fidget: MascotAction? = null

    /** La acción que la mascota decidió hacer sola (una vez); null si no toca. */
    fun takeFidget(): MascotAction? = fidget.also { fidget = null }

    private fun rand(a: Int, b: Int) = a + random.nextFloat() * (b - a)

    /** (Re)enter a state: clear pending blink/glance, look ahead, reschedule. */
    fun enter(state: MascotStateSpec, nowMs: Long) {
        spec = state
        timers.clear()
        lookX = 0f
        lookY = 0f
        fidget = null
        blinkStartMs = Long.MIN_VALUE
        val b = state.blink
        val g = state.glance
        nextBlinkMs = if (b != null) nowMs + (rand(b.minMs, b.maxMs) * (0.5f + random.nextFloat() * 0.5f)).toLong() else Long.MAX_VALUE
        nextGlanceMs = if (g != null) nowMs + rand(g.minMs, g.maxMs).toLong() else Long.MAX_VALUE
        nextFidgetMs = if (state.fidgets) nowMs + rand(FIDGET_MIN_MS, FIDGET_MAX_MS).toLong() else Long.MAX_VALUE
    }

    /** Clears an ongoing glance (reduced motion switched on). */
    fun stopGlancing() {
        lookX = 0f
        lookY = 0f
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
        if (nowMs >= nextFidgetMs) {
            if (!reducedMotion) fidget = pickFidget()
            nextFidgetMs = nowMs + rand(FIDGET_MIN_MS, FIDGET_MAX_MS).toLong()
        }
    }

    private fun pickFidget(): MascotAction {
        val r = random.nextFloat()
        return when {
            r < 0.55f -> MascotAction.LookAround
            r < 0.8f -> MascotAction.Bounce
            else -> MascotAction.Nod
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

    /** Mira a un punto al azar (a los lados, arriba o abajo); a veces, después, al lado contrario. */
    private fun glance(g: GlanceSpec, nowMs: Long) {
        val angle = random.nextFloat() * 2f * kotlin.math.PI.toFloat()
        val x = kotlin.math.cos(angle)
        val y = kotlin.math.sin(angle) * 0.7f // arriba/abajo, un poco menos que a los lados
        val hold = rand(g.holdMinMs, g.holdMaxMs)
        lookX = x
        lookY = y
        timers += Timer(nowMs + hold.toLong()) { t ->
            lookX = 0f
            lookY = 0f
            if (random.nextFloat() < 0.3f) { // sometimes check the other side too
                lookX = -x
                lookY = y * 0.5f
                timers += Timer(t + (hold * 0.7f).toLong()) {
                    lookX = 0f
                    lookY = 0f
                }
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

/** Cada cuánto, en un estado tranquilo, la mascota hace algo por su cuenta. */
private const val FIDGET_MIN_MS = 14_000
private const val FIDGET_MAX_MS = 38_000
