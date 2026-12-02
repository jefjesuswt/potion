package dev.potion.ui.mascot

import dev.potion.shared.session.SessionActivity
import dev.potion.shared.session.WorkKind
import dev.potion.ui.persona.listMascot
import dev.potion.ui.persona.toMascotState
import kotlin.math.abs
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue

class MascotActivityTest {
    private val still = Desync(tempo = 1f, phase = 0f)
    private val tier = SizeTier.of(40f)

    private fun input(state: MascotState, reduced: Boolean = false) = MascotInput(
        shape = MascotShapes.byId("flask"),
        color = MascotPalette.byId("teal"),
        state = state,
        tier = tier,
        dark = true,
        reducedMotion = reduced,
    )

    @Test
    fun sessionActivityMapsToContractMascotStatesAndTags() {
        assertEquals(MascotState.Thinking, SessionActivity.Thinking.toMascotState())
        assertEquals(MascotState.Writing, SessionActivity.Writing.toMascotState())
        assertEquals(MascotState.WorkingReading, SessionActivity.Working(WorkKind.Reading).toMascotState())
        assertEquals(MascotState.WorkingEditing, SessionActivity.Working(WorkKind.Editing).toMascotState())
        assertEquals(MascotState.WorkingRunning, SessionActivity.Working(WorkKind.Running).toMascotState())
        assertEquals(MascotState.Done, SessionActivity.Done.toMascotState())
        assertEquals(MascotState.WaitingPermission, SessionActivity.WaitingPermission.toMascotState())

        // En listas, Idle y Stopped miran al chat (Reading); las actividades en vivo se muestran tal cual.
        assertEquals(MascotState.Reading, SessionActivity.Idle.listMascot())
        assertEquals(MascotState.Reading, SessionActivity.Stopped.listMascot())
        assertEquals(MascotState.Thinking, SessionActivity.Thinking.listMascot())
        assertEquals(MascotState.WorkingEditing, SessionActivity.Working(WorkKind.Editing).listMascot())

        // Etiquetas de test tag `mascot_activity`.
        assertEquals("thinking", MascotState.Thinking.activityTag)
        assertEquals("writing", MascotState.Writing.activityTag)
        assertEquals("working:reading", MascotState.WorkingReading.activityTag)
        assertEquals("working:editing", MascotState.WorkingEditing.activityTag)
        assertEquals("working:running", MascotState.WorkingRunning.activityTag)
    }

    @Test
    fun activityStatesAnimateDistinctChangingKeyframes() {
        // Thinking: ojos arriba y a un lado, cabeza ladeada (r > 0), puntitos y balanceo lento.
        val think0 = sampleMotion(MascotStateSpecs.of(MascotState.Thinking), 0f, 0f, still, tier, reduced = false)
        val thinkMid = sampleMotion(MascotStateSpecs.of(MascotState.Thinking), 1800f, 1800f, still, tier, reduced = false)
        assertTrue(think0.bob.r > 0f && thinkMid.bob.r > think0.bob.r, "Thinking tilts and sways: $think0 -> $thinkMid")
        assertTrue(think0.overlay(MascotOverlay.Dots).size == 3)
        val thinkSpec = MascotStateSpecs.of(MascotState.Thinking)
        assertTrue(thinkSpec.pose.ty < 0f && thinkSpec.pose.tx > 0f, "Thinking eyes up and aside")

        // Writing: mira abajo, cabeceo rítmico corto.
        val write0 = sampleMotion(MascotStateSpecs.of(MascotState.Writing), 0f, 0f, still, tier, reduced = false)
        val writeMid = sampleMotion(MascotStateSpecs.of(MascotState.Writing), 475f, 475f, still, tier, reduced = false)
        assertTrue(writeMid.bob.ty < write0.bob.ty, "Writing bobs: ${write0.bob} -> ${writeMid.bob}")
        assertTrue(writeMid.pitch < write0.pitch, "Writing nods down: ${write0.pitch} -> ${writeMid.pitch}")
        assertTrue(MascotStateSpecs.of(MascotState.Writing).pose.ty > 2.5f)

        // Working(Reading): bob de trabajo + cabeza y ojos escaneando de lado a lado.
        val readA = MascotAnimator(Random(3))
        val rf1 = readA.frame(0, input(MascotState.WorkingReading))
        val rf2 = readA.frame(425, input(MascotState.WorkingReading))
        val rf3 = readA.frame(1275, input(MascotState.WorkingReading))
        assertTrue(rf2.eyes.lookX > 0.5f && rf3.eyes.lookX < -0.5f, "WorkingReading scans eyes left/right: ${rf2.eyes.lookX}, ${rf3.eyes.lookX}")
        assertNotEquals(rf1.motion.yaw, rf2.motion.yaw)

        // Working(Editing): rebote rápido de tecleo.
        val edit0 = sampleMotion(MascotStateSpecs.of(MascotState.WorkingEditing), 0f, 0f, still, tier, reduced = false)
        val editMid = sampleMotion(MascotStateSpecs.of(MascotState.WorkingEditing), 210f, 210f, still, tier, reduced = false)
        assertTrue(editMid.bob.ty < edit0.bob.ty && editMid.breathe.sy > edit0.breathe.sy)

        // Working(Running): bob de trabajo, cara concentrada (Focused) y burbujas subiendo.
        val runA = MascotAnimator(Random(5))
        val wf1 = runA.frame(0, input(MascotState.WorkingRunning))
        val wf2 = runA.frame(410, input(MascotState.WorkingRunning))
        assertTrue(wf2.eyes.left.spec.lid > 0.2f, "WorkingRunning uses Focused eyes")
        assertEquals(3, wf2.motion.overlay(MascotOverlay.Bubbles).size)
        assertNotEquals(wf1.motion.bob.ty, wf2.motion.bob.ty)
    }

    @Test
    fun idleLifeSchedulesAllSixNonRepeatingFidgetsUnder1200msAndDesyncsMascots() {
        // ADR 0043: cada gesto de reposo dura < 1,2 s.
        assertEquals(6, IDLE_FIDGETS.size)
        for (f in IDLE_FIDGETS) {
            val dur = MascotActions.of(f).durationMs
            assertTrue(dur < 1200, "$f lasts $dur ms (>= 1200)")
        }

        val life = MascotLife(Random(42))
        life.enter(MascotStateSpecs.of(MascotState.Idle), 0L)

        var sawBlink = false
        var sawGlance = false
        val fidgets60s = mutableListOf<MascotAction>()
        val allFidgets = mutableListOf<MascotAction>()
        var prev: MascotAction? = null
        var lastFidgetAt: Long? = null

        // 10 minutos en pasos de 50 ms.
        for (step in 0..12_000) {
            val t = step * 50L
            life.tick(t, reducedMotion = false)
            if (life.blinkScaleY(t) < 0.5f) sawBlink = true
            if (abs(life.lookX) > 0.1f || abs(life.lookY) > 0.1f) sawGlance = true
            val next = life.takeFidget()
            if (next != null) {
                val (f, _) = next
                assertNotEquals(prev, f, "dos gestos iguales seguidos: $f")
                lastFidgetAt?.let { lt ->
                    val dt = t - lt
                    assertTrue(dt in (FIDGET_MIN_MS - 50L)..(FIDGET_MAX_MS + 50L), "intervalo $dt ms fuera de 8..20 s")
                }
                lastFidgetAt = t
                prev = f
                if (t <= 60_000L) fidgets60s += f
                allFidgets += f
            }
        }

        assertTrue(sawBlink, "idle debe parpadear")
        assertTrue(sawGlance, "idle debe mirar alrededor")
        assertTrue(fidgets60s.toSet().size >= 2, "al menos 2 gestos distintos en 60 s: $fidgets60s")
        assertEquals(IDLE_FIDGETS.toSet(), allFidgets.toSet(), "deben aparecer los 6 gestos")

        // Dos mascotas tienen fase y tempo distintos.
        val a = MascotAnimator(Random(11))
        val b = MascotAnimator(Random(29))
        assertTrue(abs(a.desync.phase - b.desync.phase) > 1e-4f)
        assertTrue(a.desync.tempo in 0.9f..1.1f && b.desync.tempo in 0.9f..1.1f)
    }

    @Test
    fun reducedMotionRemovesHopsAndFidgetsButKeepsSoftBreathingBlinksAndStateFaces() {
        val full = sampleMotion(MascotStateSpecs.of(MascotState.WaitingPermission), 180f, 2100f, still, tier, reduced = false)
        val red = sampleMotion(MascotStateSpecs.of(MascotState.WaitingPermission), 180f, 2100f, still, tier, reduced = true)
        assertTrue(full.hop.ty < -1f, "full motion hops")
        assertEquals(0f, red.hop.ty, "reduced motion has no hop")
        assertTrue(red.breathe.sy > 1f && red.breathe.sy < 1.02f, "softer breathing stays: ${red.breathe.sy}")
        assertEquals(0.35f, red.overlay(MascotOverlay.Halo).single().o)

        // Stopped sigue completamente quieta en movimiento reducido.
        val stopped = sampleMotion(MascotStateSpecs.of(MascotState.Stopped), 2100f, 2100f, still, tier, reduced = true)
        assertEquals(Xf.Identity, stopped.breathe)

        // Parpadeo activo, sin miradas ni gestos en movimiento reducido.
        val anim = MascotAnimator(Random(7))
        var sawBlink = false
        for (step in 0..400) {
            val f = anim.frame(step * 30L, input(MascotState.Idle, reduced = true))
            assertEquals(0f, f.eyes.lookX, "sin miradas en movimiento reducido")
            assertEquals(Xf.Identity, f.action.xf, "sin gestos en movimiento reducido")
            if (f.eyes.blinkSy < 0.5f) sawBlink = true
        }
        assertTrue(sawBlink, "el parpadeo se mantiene en movimiento reducido")

        // Cada actividad conserva su cara/pose diferenciable bajo movimiento reducido.
        val thinking = anim.frame(15_000L, input(MascotState.Thinking, reduced = true))
        val writing = anim.frame(15_100L, input(MascotState.Writing, reduced = true))
        val working = anim.frame(15_200L, input(MascotState.WorkingRunning, reduced = true))
        assertTrue(thinking.eyes.pose.ty < 0f && thinking.motion.overlay(MascotOverlay.Dots).size == 3)
        assertTrue(writing.eyes.pose.ty > 2f)
        assertTrue(working.eyes.left.spec.lid > 0.2f && working.motion.overlay(MascotOverlay.Bubbles).isNotEmpty())
    }
}
