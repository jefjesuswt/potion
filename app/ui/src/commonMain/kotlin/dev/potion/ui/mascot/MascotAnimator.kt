package dev.potion.ui.mascot

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import kotlin.random.Random

/** What the caller asks a mascot to show. */
internal data class MascotInput(
    val shape: MascotShape,
    val color: MascotColor,
    val state: MascotState,
    val tier: SizeTier,
    val dark: Boolean,
    val reducedMotion: Boolean,
)

/** Resolved colours of one frame. [fill] is the palette colour (overlays); [body] may be drained (stopped). */
internal data class MascotInk(val body: Color, val fill: Color, val eye: Color)

/** Eye layer of one frame: glance offset (viewBox units), pose, blink, per-variant alpha. */
internal data class EyeFrame(
    val lookX: Float,
    val pose: EyePose,
    val blinkSy: Float,
    val alpha: Map<MascotEyes, Float>,
    val groupAlpha: Float,
)

internal data class MascotFrame(val motion: MotionSample, val eyes: EyeFrame, val ink: MascotInk)

/**
 * Per-instance animation state: desync (tempo/phase), state entry time, blink/glance scheduler and the
 * CSS-like transitions (glance 220 ms, eye pose 280 ms, eye cross-fade 140 ms, body fill 450 ms).
 * [frame] is called with the mascot's own clock (ms since it first appeared).
 */
internal class MascotAnimator(random: Random = Random.Default) {
    private val clock = Desync(tempo = 0.9f + random.nextFloat() * 0.2f, phase = random.nextFloat())
    private val life = MascotLife(random)

    private var current: MascotInput? = null
    private var stateStartMs = 0L

    private val look = floatTween(220, TransitionEase.settle, 0f)
    private val pose = poseTween(280, TransitionEase.settle, EyePose.Neutral)
    private val eyeAlpha = MascotEyes.entries.associateWith { floatTween(140, TransitionEase.css, 0f) }
    private val body = colorTween(450, TransitionEase.css, Color.Unspecified)

    fun frame(nowMs: Long, input: MascotInput): MascotFrame {
        update(input, nowMs)
        val spec = MascotStateSpecs.of(input.state)
        life.tick(nowMs, input.reducedMotion)
        look.retarget(life.look * EyeGlyphs.GLANCE_X, nowMs, snap = input.reducedMotion)

        val motion = sampleMotion(
            spec, (nowMs - stateStartMs).toFloat(), nowMs.toFloat(), clock, input.tier, input.reducedMotion,
        )
        val eyes = EyeFrame(
            lookX = look.valueAt(nowMs),
            pose = pose.valueAt(nowMs),
            blinkSy = life.blinkScaleY(nowMs),
            alpha = eyeAlpha.mapValues { it.value.valueAt(nowMs) },
            groupAlpha = if (input.state == MascotState.Stopped) 0.85f else 1f,
        )
        val fill = input.color.fill(input.dark)
        return MascotFrame(motion, eyes, MascotInk(body.valueAt(nowMs), fill, input.color.eye(input.dark)))
    }

    private fun update(input: MascotInput, nowMs: Long) {
        val prev = current
        if (prev == input) return
        current = input
        val first = prev == null
        val snap = first || input.reducedMotion
        val spec = MascotStateSpecs.of(input.state)

        if (prev?.state != input.state) {
            stateStartMs = nowMs
            life.enter(spec, nowMs)
        }
        if (input.reducedMotion && prev?.reducedMotion == false) life.stopGlancing()

        pose.retarget(spec.pose, nowMs, snap)
        eyeAlpha.forEach { (variant, tween) -> tween.retarget(if (variant == spec.eyes) 1f else 0f, nowMs, snap) }
        val fill = input.color.fill(input.dark)
        val drained = if (spec.desaturate > 0f) lerp(fill, MascotUiColors.stopGray(input.dark), spec.desaturate) else fill
        body.retarget(drained, nowMs, snap || prev?.dark != input.dark)
    }
}
