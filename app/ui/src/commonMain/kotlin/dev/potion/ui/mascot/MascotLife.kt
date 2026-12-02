package dev.potion.ui.mascot

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import kotlin.random.Random

/** Los 6 gestos de reposo variados del contrato (`docs/features/mascotas-animadas.md`), cada uno < 1,2 s. */
internal val IDLE_FIDGETS: List<MascotAction> = listOf(
    MascotAction.LookAround,
    MascotAction.Bounce,
    MascotAction.Nod,
    MascotAction.Yawn,
    MascotAction.Stretch,
    MascotAction.GlanceNeighbor,
)

/** Cada cuánto, en reposo, la mascota hace un gesto por su cuenta (8–20 s). */
internal const val FIDGET_MIN_MS = 8_000
internal const val FIDGET_MAX_MS = 20_000
private const val SLEEP_SHIFT_MIN_MS = 12_000
private const val SLEEP_SHIFT_MAX_MS = 25_000

/**
 * Blink, glance, varied idle-fidget and sleeping-posture scheduler for one mascot (PORTING.md +
 * `docs/features/mascotas-animadas.md`), ticked with the mascot's clock.
 */
internal class MascotLife(private val random: Random) {
    private class Timer(val atMs: Long, val action: (Long) -> Unit)

    private var spec: MascotStateSpec? = null
    private var nextBlinkMs = Long.MAX_VALUE
    private var nextGlanceMs = Long.MAX_VALUE
    private var nextFidgetMs = Long.MAX_VALUE
    private var nextSleepShiftMs = Long.MAX_VALUE
    private val timers = mutableListOf<Timer>()

    private var blinkStartMs = Long.MIN_VALUE
    private var blinkAnim: MascotAnim = MascotAnims.blink

    var lookX: Float = 0f
        private set
    var lookY: Float = 0f
        private set
    var sleepYaw: Float = 0f
        private set
    var sleepRoll: Float = 0f
        private set

    private var lastFidget: MascotAction? = null
    private var fidget: Pair<MascotAction, Int>? = null

    /** La acción y dirección (+1/-1) que la mascota decidió hacer sola (una vez); null si no toca. */
    fun takeFidget(): Pair<MascotAction, Int>? = fidget.also { fidget = null }

    private fun rand(a: Int, b: Int) = a + random.nextFloat() * (b - a)
    private fun randRange(a: Float, b: Float) = a + random.nextFloat() * (b - a)

    /** (Re)enter a state: clear pending blink/glance, look ahead, reschedule. */
    fun enter(state: MascotStateSpec, nowMs: Long) {
        spec = state
        timers.clear()
        lookX = 0f
        lookY = 0f
        sleepYaw = 0f
        sleepRoll = 0f
        fidget = null
        blinkStartMs = Long.MIN_VALUE
        val b = state.blink
        val g = state.glance
        nextBlinkMs = if (b != null) nowMs + (rand(b.minMs, b.maxMs) * (0.5f + random.nextFloat() * 0.5f)).toLong() else Long.MAX_VALUE
        nextGlanceMs = if (g != null) nowMs + rand(g.minMs, g.maxMs).toLong() else Long.MAX_VALUE
        nextFidgetMs = if (state.fidgets) {
            nowMs + (rand(FIDGET_MIN_MS, FIDGET_MAX_MS) * (0.35f + 0.65f * random.nextFloat())).toLong()
        } else {
            Long.MAX_VALUE
        }
        nextSleepShiftMs = if (state.sleepingShift) nowMs + rand(SLEEP_SHIFT_MIN_MS, SLEEP_SHIFT_MAX_MS).toLong() else Long.MAX_VALUE
    }

    /** Clears an ongoing glance (reduced motion switched on), keeping any scheduled double-blink. */
    fun stopGlancing() {
        lookX = 0f
        lookY = 0f
        fidget = null
        timers.clear()
    }

    fun tick(nowMs: Long, reducedMotion: Boolean) {
        val st = spec ?: return
        runDueTimers(nowMs, reducedMotion)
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
            if (!reducedMotion) {
                val chosen = pickFidget()
                val dir = if (random.nextBoolean()) 1 else -1
                fidget = chosen to dir
            }
            nextFidgetMs = nowMs + rand(FIDGET_MIN_MS, FIDGET_MAX_MS).toLong()
        }
        if (nowMs >= nextSleepShiftMs) {
            if (!reducedMotion) {
                sleepYaw = randRange(-14f, 14f)
                sleepRoll = randRange(-4.5f, 4.5f)
            }
            nextSleepShiftMs = nowMs + rand(SLEEP_SHIFT_MIN_MS, SLEEP_SHIFT_MAX_MS).toLong()
        }
        if (st.scanEyes) {
            if (reducedMotion) {
                lookX = 0f
                lookY = 0f
            } else {
                lookX = sin((nowMs / 1700.0) * 2.0 * PI).toFloat() * 0.9f
                lookY = 0.15f
            }
        }
    }

    private fun pickFidget(): MascotAction {
        val candidates = IDLE_FIDGETS.filter { it != lastFidget }
        val chosen = candidates[random.nextInt(candidates.size)]
        lastFidget = chosen
        return chosen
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
        val angle = random.nextFloat() * 2f * PI.toFloat()
        val x = cos(angle)
        val y = sin(angle) * 0.7f
        val hold = rand(g.holdMinMs, g.holdMaxMs)
        lookX = x
        lookY = y
        timers += Timer(nowMs + hold.toLong()) { t ->
            lookX = 0f
            lookY = 0f
            if (random.nextFloat() < 0.3f) {
                lookX = -x
                lookY = y * 0.5f
                timers += Timer(t + (hold * 0.7f).toLong()) {
                    lookX = 0f
                    lookY = 0f
                }
            }
        }
    }

    private fun runDueTimers(nowMs: Long, reducedMotion: Boolean) {
        while (true) {
            val due = timers.filter { it.atMs <= nowMs }
            if (due.isEmpty()) return
            timers.removeAll(due)
            due.sortedBy { it.atMs }.forEach {
                it.action(it.atMs)
                if (reducedMotion) {
                    lookX = 0f
                    lookY = 0f
                }
            }
        }
    }
}
