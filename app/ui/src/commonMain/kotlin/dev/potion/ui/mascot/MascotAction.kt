package dev.potion.ui.mascot

/** Cosas que una mascota puede hacer una vez (además de lo que hace en bucle según su estado). */
enum class MascotAction {
    Jump, Bounce, Nod, ShakeHead, Laugh, Angry, Spin, Lunge, Hit, Faint, Celebrate, LookAround, Sigh,
    Yawn, Stretch, GlanceNeighbor,
}

/**
 * Pide una acción. Cambiar [id] la repite aunque sea la misma. [toward]: +1 derecha, −1 izquierda, siempre
 * "hacia el otro": un ataque se lanza hacia ese lado; un golpe viene de ese lado y la empuja al contrario.
 */
data class MascotCue(val action: MascotAction, val id: Long, val toward: Int = 1)

/** Efectos que una acción saca alrededor de la mascota. */
internal enum class MascotEffect {
    /** Estrella de choque en el lado del golpe. */
    Impact,
    /** Vena de enfado (💢) arriba. */
    Vein,
    /** Estrellitas girando sobre la cabeza. */
    DizzyStars,
    /** Destellos de alegría. */
    Sparkles,
}

/** A partir de [atMs] (y hasta [untilMs] si se indica) la acción pone esta cara. */
internal data class FaceCue(val atMs: Int, val expression: MascotExpression, val untilMs: Int? = null)

/** Un efecto visible entre [fromMs] y [toMs]. */
internal data class EffectCue(val effect: MascotEffect, val fromMs: Int, val toMs: Int)

/**
 * Una acción: [motion] mueve todo el cuerpo (tx/ty/r/escala, giro y cabeceo de la cabeza) en unidades de
 * viewBox; [faces] y [effects], lo que cambia por el camino. Las tx y los giros son "hacia la derecha":
 * con toward = −1 se reflejan.
 */
internal data class ActionSpec(
    val motion: MascotAnim,
    val faces: List<FaceCue> = emptyList(),
    val effects: List<EffectCue> = emptyList(),
    val mirrorPitch: Boolean = false,
) {
    val durationMs: Int get() = motion.durationMs
}

internal object MascotActions {
    private fun anim(name: String, ms: Int, vararg k: Keyframe, ease: Ease = Ease.InOut) =
        MascotAnim(name, ms, ease, loop = false, amp = MascotAmp.Attention, *k)

    private val specs: Map<MascotAction, ActionSpec> = mapOf(
        // Se agacha, salta alto y aterriza aplastándose.
        MascotAction.Jump to ActionSpec(
            anim("jump", 900,
                f(0f), f(0.12f, ty = 3f, sx = 1.12f, sy = 0.86f, ease = Ease.Out),
                f(0.42f, ty = -26f, sx = 0.9f, sy = 1.12f, ease = Ease.In),
                f(0.72f, ty = 0f, sx = 1.14f, sy = 0.84f, ease = Ease.Out),
                f(0.86f, ty = -3f, sx = 0.97f, sy = 1.03f), f(1f)),
            faces = listOf(FaceCue(80, MascotExpression.Happy, 820)),
        ),
        // Botecito breve de emoción (< 1,2 s, ADR 0043).
        MascotAction.Bounce to ActionSpec(
            anim("bounce", 1020,
                f(0f), f(0.18f, ty = -9.5f, sx = 0.95f, sy = 1.06f, ease = Ease.In),
                f(0.36f, ty = 0f, sx = 1.08f, sy = 0.92f, ease = Ease.Out),
                f(0.58f, ty = -6.5f, r = -4f, ease = Ease.In),
                f(0.76f, ty = 0f, sx = 1.05f, sy = 0.95f), f(1f)),
            faces = listOf(FaceCue(0, MascotExpression.Happy, 980)),
        ),
        // Sí con la cabeza: dos cabeceos (< 1,2 s, ADR 0043).
        MascotAction.Nod to ActionSpec(
            anim("nod", 860, f(0f), f(0.22f, pitch = -20f, ty = 1.4f), f(0.44f, pitch = 5f), f(0.66f, pitch = -16f, ty = 1f), f(0.85f, pitch = 3f), f(1f)),
        ),
        // No con la cabeza: gira a un lado y a otro.
        MascotAction.ShakeHead to ActionSpec(
            anim("shakeHead", 1000, f(0f), f(0.15f, yaw = -32f), f(0.35f, yaw = 32f), f(0.55f, yaw = -26f), f(0.75f, yaw = 18f), f(1f)),
            faces = listOf(FaceCue(0, MascotExpression.Skeptical, 980)),
        ),
        // Carcajada: tiembla deprisa, se echa hacia atrás y se balancea.
        MascotAction.Laugh to ActionSpec(
            anim("laugh", 1600,
                f(0f), f(0.06f, ty = -3f, r = -5f, pitch = 14f), f(0.12f, ty = 0f, r = 5f, pitch = 16f, sx = 1.04f, sy = 0.96f),
                f(0.18f, ty = -3f, r = -5f, pitch = 14f), f(0.24f, ty = 0f, r = 5f, pitch = 16f, sx = 1.04f, sy = 0.96f),
                f(0.3f, ty = -3f, r = -5f, pitch = 14f), f(0.36f, ty = 0f, r = 5f, pitch = 16f, sx = 1.04f, sy = 0.96f),
                f(0.44f, ty = -2f, r = -4f, pitch = 10f), f(0.52f, ty = 0f, r = 4f, pitch = 10f),
                f(0.6f, ty = -2f, r = -3f, pitch = 8f), f(0.7f, ty = 0f, r = 2f, pitch = 4f), f(1f)),
            faces = listOf(FaceCue(0, MascotExpression.Laugh, 1500)),
            effects = listOf(EffectCue(MascotEffect.Sparkles, 100, 1000)),
        ),
        // Se enfada: se infla, pisa fuerte dos veces y tiembla.
        MascotAction.Angry to ActionSpec(
            anim("angry", 1300,
                f(0f), f(0.12f, sx = 1.1f, sy = 0.9f, ty = 2f, ease = Ease.Out), f(0.22f, ty = -6f, sy = 1.06f, ease = Ease.In),
                f(0.3f, ty = 1f, sx = 1.12f, sy = 0.88f, ease = Ease.Out), f(0.4f, ty = -5f, ease = Ease.In), f(0.48f, ty = 1f, sx = 1.1f, sy = 0.9f),
                f(0.56f, tx = -2f), f(0.62f, tx = 2f), f(0.68f, tx = -2f), f(0.74f, tx = 2f), f(0.8f, tx = -1f), f(1f)),
            faces = listOf(FaceCue(0, MascotExpression.Angry)),
            effects = listOf(EffectCue(MascotEffect.Vein, 120, 1300)),
        ),
        // Vuelta entera sobre su eje, con un saltito: se le ve la espalda a mitad.
        MascotAction.Spin to ActionSpec(
            anim("spin", 1000, f(0f), f(0.1f, sx = 1.08f, sy = 0.92f, ty = 1f), f(0.5f, ty = -10f, yaw = 180f), f(0.9f, ty = 0f, yaw = 360f, sx = 1.06f, sy = 0.94f), f(1f, yaw = 360f)),
            faces = listOf(FaceCue(0, MascotExpression.Happy, 960)),
        ),
        // Ataque: carga hacia atrás, se lanza hacia el lado y vuelve.
        MascotAction.Lunge to ActionSpec(
            anim("lunge", 900,
                f(0f), f(0.25f, tx = -7f, r = -8f, sx = 0.92f, sy = 1.06f, yaw = 20f, ease = Ease.Out),
                f(0.42f, tx = 26f, r = 14f, sx = 1.12f, sy = 0.9f, yaw = 25f, ease = Ease.In),
                f(0.55f, tx = 22f, r = 8f, yaw = 25f), f(1f)),
            faces = listOf(FaceCue(0, MascotExpression.Angry)),
        ),
        // Golpe recibido (desde el lado de toward): retrocede ladeada, se marea y se recompone.
        MascotAction.Hit to ActionSpec(
            anim("hit", 1300,
                f(0f), f(0.08f, tx = -16f, r = -18f, sx = 0.86f, sy = 1.08f, yaw = 20f, ease = Ease.Out),
                f(0.3f, tx = -12f, r = -10f, yaw = 10f), f(0.5f, tx = -6f, r = 6f), f(0.7f, tx = -2f, r = -3f), f(1f)),
            faces = listOf(FaceCue(0, MascotExpression.Dizzy, 900), FaceCue(900, MascotExpression.Angry)),
            effects = listOf(EffectCue(MascotEffect.Impact, 0, 420), EffectCue(MascotEffect.DizzyStars, 120, 1100)),
        ),
        // Se desmaya: cae de lado, se queda un momento y se levanta.
        MascotAction.Faint to ActionSpec(
            anim("faint", 2400,
                f(0f), f(0.08f, ty = -4f, r = -6f, ease = Ease.Out), f(0.25f, ty = 14f, r = 88f, sx = 1.04f, sy = 0.94f, ease = Ease.In),
                f(0.3f, ty = 12f, r = 82f), f(0.65f, ty = 12f, r = 86f), f(0.85f, ty = -3f, r = -6f, ease = Ease.Out), f(1f)),
            faces = listOf(FaceCue(150, MascotExpression.Dizzy, 2000)),
            effects = listOf(EffectCue(MascotEffect.DizzyStars, 600, 2000)),
        ),
        // Celebra: salto con vuelta y destellos.
        MascotAction.Celebrate to ActionSpec(
            anim("celebrate", 1400,
                f(0f), f(0.1f, ty = 3f, sx = 1.12f, sy = 0.86f, ease = Ease.Out),
                f(0.45f, ty = -28f, yaw = 360f, sx = 0.92f, sy = 1.1f, ease = Ease.In),
                f(0.75f, ty = 0f, yaw = 360f, sx = 1.12f, sy = 0.86f, ease = Ease.Out), f(0.88f, ty = -4f, yaw = 360f), f(1f, yaw = 360f)),
            faces = listOf(FaceCue(0, MascotExpression.Happy, 1380)),
            effects = listOf(EffectCue(MascotEffect.Sparkles, 500, 1400)),
        ),
        // Mira alrededor: a un lado, al otro y vuelve (< 1,2 s, ADR 0043).
        MascotAction.LookAround to ActionSpec(
            anim("lookAround", 1120,
                f(0f), f(0.24f, yaw = -32f, pitch = 8f), f(0.62f, yaw = 32f, pitch = 4f),
                f(0.85f, yaw = 16f, pitch = -6f), f(1f)),
            faces = listOf(FaceCue(0, MascotExpression.Surprised, 360)),
        ),
        // Suspiro: se hunde, mira abajo y se vuelve a enderezar.
        MascotAction.Sigh to ActionSpec(
            anim("sigh", 1800, f(0f), f(0.2f, ty = -2f, sy = 1.04f), f(0.5f, ty = 3f, sx = 1.06f, sy = 0.93f, pitch = -18f), f(0.8f, ty = 2f, pitch = -14f), f(1f)),
            faces = listOf(FaceCue(0, MascotExpression.Sad, 1700)),
        ),
        // Bostezo breve en reposo: ojos somnolientos y vuelta (< 1,2 s, ADR 0043).
        MascotAction.Yawn to ActionSpec(
            anim("yawn", 1140,
                f(0f), f(0.28f, ty = -2f, sx = 0.96f, sy = 1.06f, pitch = 12f),
                f(0.62f, ty = -1f, sx = 0.97f, sy = 1.05f, pitch = 14f),
                f(0.84f, ty = 1.2f, sx = 1.04f, sy = 0.95f, pitch = -4f), f(1f)),
            faces = listOf(FaceCue(180, MascotExpression.Sleepy, 920)),
        ),
        // Estirarse: se encoge, se estira hacia arriba y se asienta (< 1,2 s, ADR 0043).
        MascotAction.Stretch to ActionSpec(
            anim("stretch", 1040,
                f(0f), f(0.16f, sx = 1.06f, sy = 0.93f, ty = 1.2f),
                f(0.5f, sx = 0.91f, sy = 1.13f, ty = -3.5f, pitch = 8f),
                f(0.78f, sx = 1.04f, sy = 0.96f, ty = 0.5f), f(1f)),
        ),
        // Girarse a mirar a la mascota de al lado en la lista (< 1,2 s, ADR 0043).
        MascotAction.GlanceNeighbor to ActionSpec(
            anim("glanceNeighbor", 1060,
                f(0f), f(0.24f, yaw = 26f, pitch = 12f, r = 4f),
                f(0.72f, yaw = 26f, pitch = 12f, r = 4f), f(1f)),
            mirrorPitch = true,
        ),
    )

    fun of(a: MascotAction): ActionSpec = specs.getValue(a)
}

/** Lo que hace una acción en un instante: transformación (ya reflejada según [toward]), cara y efectos. */
internal data class ActionSample(val xf: Xf, val expression: MascotExpression?, val effects: Set<MascotEffect>, val toward: Int)

/** Muestrea [spec] [elapsedMs] después de empezar; null cuando ya terminó. */
internal fun sampleAction(spec: ActionSpec, elapsedMs: Float, toward: Int, amp: Float): ActionSample? {
    if (elapsedMs < 0f || elapsedMs > spec.durationMs) return null
    val raw = spec.motion.sample(elapsedMs / spec.durationMs, amp)
    val dir = if (toward < 0) -1f else 1f
    val xf = raw.copy(
        tx = raw.tx * dir,
        r = raw.r * dir,
        yaw = raw.yaw * dir,
        pitch = if (spec.mirrorPitch) raw.pitch * dir else raw.pitch,
    )
    val ms = elapsedMs.toInt()
    val face = spec.faces.lastOrNull { ms >= it.atMs && (it.untilMs == null || ms < it.untilMs) }?.expression
    val effects = spec.effects.filter { ms in it.fromMs..it.toMs }.map { it.effect }.toSet()
    return ActionSample(xf, face, effects, toward)
}
