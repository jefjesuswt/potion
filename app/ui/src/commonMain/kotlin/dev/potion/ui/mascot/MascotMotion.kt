package dev.potion.ui.mascot

/** How an overlay animates (SPEC.overlays): its animation stack, number of copies and stagger between them. */
internal data class OverlaySpec(val plays: List<Play>, val count: Int = 1, val staggerMs: Int = 0, val base: Xf = Xf.Identity)

internal object MascotOverlays {
    private val A = MascotAnims

    val specs: Map<MascotOverlay, OverlaySpec> = mapOf(
        MascotOverlay.Bubbles to OverlaySpec(listOf(A.rise.at()), count = 3, staggerMs = 500),
        MascotOverlay.Dots to OverlaySpec(listOf(A.dot.at()), count = 3, staggerMs = 160, base = Xf(o = 0.7f)),
        MascotOverlay.Alert to OverlaySpec(listOf(A.pop.at(), A.pulse.at(380))),
        MascotOverlay.Halo to OverlaySpec(listOf(A.halo.at()), base = Xf(o = 0.35f)),
        MascotOverlay.Sweat to OverlaySpec(listOf(A.sweat.at()), base = Xf(o = 0.9f)),
        MascotOverlay.Sparkles to OverlaySpec(listOf(A.spark.at()), count = 2, staggerMs = 140, base = Xf(o = 0f)),
    )

    /** Reduced motion: overlays become static glyphs (PORTING.md §Reduced motion). */
    val reduced: Map<MascotOverlay, List<Xf>> = mapOf(
        MascotOverlay.Bubbles to listOf(Xf(ty = -6f), Xf(ty = -13f), Xf(o = 0f)),
        MascotOverlay.Dots to List(3) { Xf(o = 0.8f) },
        MascotOverlay.Alert to listOf(Xf.Identity),
        MascotOverlay.Halo to listOf(Xf(o = 0.35f)),
        MascotOverlay.Sweat to listOf(Xf(o = 0.9f)),
        MascotOverlay.Sparkles to List(2) { Xf(o = 0f) },
    )
}

/**
 * Motion of one frame, all in viewBox units. Layers pivot at (50, origin); overlay transforms pivot at each
 * glyph's own centre. An overlay list is empty when the state doesn't show it.
 */
internal data class MotionSample(
    val hop: Xf,
    val bob: Xf,
    val breathe: Xf,
    /** Giro en profundidad (grados). */
    val yaw: Float,
    /** Cabeceo propio del estado (grados): positivo = arriba, negativo = abajo. */
    val pitch: Float,
    val satTy: Float,
    val overlays: Map<MascotOverlay, List<Xf>>,
) {
    fun overlay(kind: MascotOverlay): List<Xf> = overlays[kind].orEmpty()
}

/** Escala de respiración en movimiento reducido (contrato estado 7: respiración suave sin rebotes ni gestos). */
private const val REDUCED_BREATHE_SCALE = 0.4f

/**
 * Pure sampler: what every layer and overlay looks like [elapsedMs] after entering [spec]
 * ([sinceMountMs] drives the satellite bob, which keeps running across states).
 */
internal fun sampleMotion(
    spec: MascotStateSpec,
    elapsedMs: Float,
    sinceMountMs: Float,
    clock: Desync,
    tier: SizeTier,
    reduced: Boolean,
): MotionSample {
    if (reduced) {
        val breathe = if (spec.id == "stopped") {
            Xf.Identity
        } else {
            val gentle = if (spec.id == "sleeping") listOf(MascotAnims.doze.at()) else listOf(MascotAnims.breathe.at())
            gentle.sampleStack(sinceMountMs, clock, { tier.amp * REDUCED_BREATHE_SCALE })
        }
        return MotionSample(
            Xf.Identity, Xf.Identity, breathe, 0f, 0f, 0f,
            spec.overlays.associateWith { MascotOverlays.reduced.getValue(it) },
        )
    }
    val amp = tier::ampOf
    val sat = if (spec.id == "stopped") 0f
    else MascotAnims.sat.at().sampleAt(sinceMountMs, clock, tier.amp)?.ty ?: 0f
    val bob = spec.bob.sampleStack(elapsedMs, clock, amp)
    val turn = spec.turn.sampleStack(elapsedMs, clock, amp)
    return MotionSample(
        hop = spec.hop.sampleStack(elapsedMs, clock, amp),
        bob = bob,
        breathe = spec.breathe.sampleStack(elapsedMs, clock, amp),
        yaw = turn.yaw,
        pitch = bob.pitch + turn.pitch,
        satTy = sat,
        overlays = spec.overlays.associateWith { kind ->
            val o = MascotOverlays.specs.getValue(kind)
            List(o.count) { i -> o.plays.sampleStack(elapsedMs, clock, amp, o.base, (o.staggerMs * i).toFloat()) }
        },
    )
}
