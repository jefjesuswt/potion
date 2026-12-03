package dev.potion.ui.mascot

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import kotlin.random.Random

/** Hacia dónde mira, −1..1 en cada eje (x: derecha, y: abajo). La cabeza acompaña a los ojos. */
data class MascotLook(val x: Float, val y: Float)

/** What the caller asks a mascot to show. */
internal data class MascotInput(
    val shape: MascotShape,
    val color: MascotColor,
    val state: MascotState,
    val tier: SizeTier,
    val dark: Boolean,
    val reducedMotion: Boolean,
    /** Cara forzada por la pantalla; null = la de su estado. */
    val expression: MascotExpression? = null,
    /** Mirada forzada por la pantalla; null = la mascota mira sola. */
    val look: MascotLook? = null,
    /** Última acción pedida (se reproduce cuando cambia su id). */
    val cue: MascotCue? = null,
    /** Sombrero y prenda (no cambian la animación: se pintan con la cabeza). */
    val outfit: MascotOutfit = MascotOutfit.None,
)

/** Resolved colours of one frame. [fill] is the palette colour (overlays); [body] may be drained (stopped). */
internal data class MascotInk(val body: Color, val fill: Color, val eye: Color)

/** Un ojo listo para pintar: su forma y cuánto se ve el óvalo (null) o cada glifo. */
internal data class EyeDraw(val spec: EyeSpec, val alpha: Map<EyeGlyph?, Float>)

/** Eye layer of one frame: mirada (unidades de viewBox), pose, parpadeo y los dos ojos. */
internal data class EyeFrame(
    val lookX: Float,
    val lookY: Float,
    val pose: EyePose,
    val blinkSy: Float,
    val left: EyeDraw,
    val right: EyeDraw,
    val dy: Float,
    val groupAlpha: Float,
)

/**
 * Cabeza y acción de un fotograma: [xf] mueve todo el cuerpo; [yaw]/[pitch] giran la cabeza (estado +
 * acción + mirada); [effects] y [effectMs] dibujan los efectos de la acción; [toward] su lado.
 */
internal data class ActionFrame(
    val xf: Xf,
    val yaw: Float,
    val pitch: Float,
    val effects: Set<MascotEffect>,
    val effectMs: Float,
    val toward: Int,
) {
    companion object {
        val None = ActionFrame(Xf.Identity, 0f, 0f, emptySet(), 0f, 1)
    }
}

internal data class MascotFrame(val motion: MotionSample, val eyes: EyeFrame, val ink: MascotInk, val action: ActionFrame = ActionFrame.None)

/** Cuánto gira la cabeza al mirar al borde (grados). */
private const val LOOK_YAW = 30f
private const val LOOK_PITCH = 22f

/**
 * Per-instance animation state: desync (tempo/phase), state entry time, blink/glance scheduler, the
 * running action, and the CSS-like transitions (mirada 260 ms, eye pose 280 ms, cara 180 ms, glifos 140 ms,
 * body fill 450 ms). [frame] is called with the mascot's own clock (ms since it first appeared).
 */
internal class MascotAnimator(random: Random = Random.Default) {
    private val clock = Desync(tempo = 0.9f + random.nextFloat() * 0.2f, phase = random.nextFloat())
    internal val desync: Desync get() = clock
    private val life = MascotLife(random)

    private var current: MascotInput? = null
    private var mountMs = Long.MIN_VALUE
    private var stateStartMs = 0L

    private var action: MascotCue? = null
    private var actionStartMs = 0L
    private var playedCueId: Long? = null

    private val lookX = floatTween(260, TransitionEase.settle, 0f)
    private val lookY = floatTween(260, TransitionEase.settle, 0f)
    private val sleepYaw = floatTween(900, Ease.InOut.easing, 0f)
    private val sleepRoll = floatTween(900, Ease.InOut.easing, 0f)
    private val pose = poseTween(280, TransitionEase.settle, EyePose.Neutral)
    private val face = Tween(180, TransitionEase.settle, MascotFaces.of(MascotExpression.Neutral)) { a, b, t ->
        FaceSpec(lerpEye(a.left, b.left, t), lerpEye(a.right, b.right, t), a.dy + (b.dy - a.dy) * t)
    }
    private val glyphs = listOf(null) + EyeGlyph.entries
    private val leftAlpha = glyphs.associateWith { floatTween(140, TransitionEase.css, if (it == null) 1f else 0f) }
    private val rightAlpha = glyphs.associateWith { floatTween(140, TransitionEase.css, if (it == null) 1f else 0f) }
    private val body = colorTween(450, TransitionEase.css, Color.Unspecified)

    fun frame(nowMs: Long, input: MascotInput): MascotFrame {
        if (mountMs == Long.MIN_VALUE) mountMs = nowMs
        update(input, nowMs)
        val spec = MascotStateSpecs.of(input.state)
        life.tick(nowMs, input.reducedMotion)
        startFidget(nowMs, input)

        val act = runningAction(nowMs, input)
        val snapFace = input.reducedMotion || input.state == MascotState.Stopped
        val stateExpr = spec.expression ?: MascotFaces.forEyes(spec.eyes)
        applyFace(act?.expression ?: input.expression ?: stateExpr, nowMs, snapFace)

        val gx = input.look?.x ?: life.lookX
        val gy = input.look?.y ?: life.lookY
        // El barrido de lectura ya es una curva suave: con tween iría con retraso y apenas se movería.
        val snapLook = input.reducedMotion || (spec.scanEyes && input.look == null)
        lookX.retarget(gx, nowMs, snap = snapLook)
        lookY.retarget(gy, nowMs, snap = snapLook)
        sleepYaw.retarget(life.sleepYaw, nowMs, snap = input.reducedMotion)
        sleepRoll.retarget(life.sleepRoll, nowMs, snap = input.reducedMotion)
        val lx = lookX.valueAt(nowMs)
        val ly = lookY.valueAt(nowMs)

        val elapsed = (nowMs - stateStartMs).coerceAtLeast(0L).toFloat()
        val sinceMount = (nowMs - mountMs).coerceAtLeast(0L).toFloat()
        val motion = sampleMotion(spec, elapsed, sinceMount, clock, input.tier, input.reducedMotion)
        val f = face.valueAt(nowMs)
        val eyes = EyeFrame(
            lookX = lx * EyeGlyphs.GLANCE_X,
            lookY = ly * EyeGlyphs.GLANCE_Y,
            pose = pose.valueAt(nowMs),
            blinkSy = life.blinkScaleY(nowMs),
            left = EyeDraw(f.left, leftAlpha.mapValues { it.value.valueAt(nowMs) }),
            right = EyeDraw(f.right, rightAlpha.mapValues { it.value.valueAt(nowMs) }),
            dy = f.dy,
            groupAlpha = if (input.state == MascotState.Stopped) 0.85f else 1f,
        )
        val headMoves = !input.reducedMotion
        val baseXf = act?.xf ?: Xf.Identity
        val actXf = if (input.state == MascotState.Sleeping && headMoves) {
            baseXf.copy(r = baseXf.r + sleepRoll.valueAt(nowMs) * input.tier.amp)
        } else {
            baseXf
        }
        val sleepY = if (input.state == MascotState.Sleeping && headMoves) sleepYaw.valueAt(nowMs) * input.tier.amp else 0f
        val actionFrame = ActionFrame(
            xf = actXf,
            // Si la pantalla fija la mirada, manda ella: se apaga el giro de reposo del estado.
            yaw = (if (input.look != null) 0f else motion.yaw) + actXf.yaw + sleepY + if (headMoves) lx * LOOK_YAW else 0f,
            pitch = (if (input.look != null) 0f else motion.pitch) + actXf.pitch - if (headMoves) ly * LOOK_PITCH else 0f,
            effects = act?.effects.orEmpty(),
            effectMs = (nowMs - actionStartMs).toFloat(),
            toward = act?.toward ?: 1,
        )
        val fill = input.color.fill(input.dark)
        return MascotFrame(motion, eyes, MascotInk(body.valueAt(nowMs), fill, input.color.eye(input.dark)), actionFrame)
    }

    /** La acción en curso (pedida o propia) muestreada ahora; null si no hay o ya terminó. */
    private fun runningAction(nowMs: Long, input: MascotInput): ActionSample? {
        val cue = action ?: return null
        val s = sampleAction(MascotActions.of(cue.action), (nowMs - actionStartMs).toFloat(), cue.toward, input.tier.ampA)
        if (s == null) action = null
        // Movimiento reducido: la acción cambia la cara, pero no mueve el cuerpo ni saca efectos.
        return if (s != null && input.reducedMotion) s.copy(xf = Xf.Identity, effects = emptySet()) else s
    }

    /** En reposo, de vez en cuando, hace algo sola (si no está ya haciendo otra cosa). */
    private fun startFidget(nowMs: Long, input: MascotInput) {
        val (f, dir) = life.takeFidget() ?: return
        if (action != null || input.reducedMotion) return
        action = MascotCue(f, id = -(nowMs + 1L), toward = dir)
        actionStartMs = nowMs
    }

    private fun applyFace(expression: MascotExpression, nowMs: Long, snap: Boolean) {
        val spec = MascotFaces.of(expression)
        face.retarget(spec, nowMs, snap)
        leftAlpha.forEach { (g, t) -> t.retarget(if (g == spec.left.glyph) 1f else 0f, nowMs, snap) }
        rightAlpha.forEach { (g, t) -> t.retarget(if (g == spec.right.glyph) 1f else 0f, nowMs, snap) }
    }

    private fun update(input: MascotInput, nowMs: Long) {
        val prev = current
        if (prev == input) return
        current = input
        val first = prev == null
        val snap = first || input.reducedMotion || input.state == MascotState.Stopped
        val spec = MascotStateSpecs.of(input.state)

        if (prev?.state != input.state) {
            stateStartMs = nowMs
            if ((action?.id ?: 0L) < 0L) action = null
            life.enter(spec, nowMs)
        }
        if (input.reducedMotion && prev?.reducedMotion == false) {
            life.stopGlancing()
            if ((action?.id ?: 0L) < 0L) action = null
        }

        val cue = input.cue
        if (cue != null && cue.id != playedCueId) {
            playedCueId = cue.id
            // Con movimiento reducido no se mueve, pero la cara sí cambia (la pone la acción mientras dura).
            action = cue
            actionStartMs = nowMs
        }

        pose.retarget(spec.pose, nowMs, snap)
        val fill = input.color.fill(input.dark)
        val drained = if (spec.desaturate > 0f) lerp(fill, MascotUiColors.stopGray(input.dark), spec.desaturate) else fill
        body.retarget(drained, nowMs, snap || prev?.dark != input.dark)
    }
}
