package dev.potion.ui.mascot

import kotlin.math.abs
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class MascotSpecTest {
    private fun near(a: Float, b: Float) = assertTrue(abs(a - b) < 1e-3f, "$a != $b")
    private val still = Desync(tempo = 1f, phase = 0f)

    @Test fun catalogsMatchTheWebSpec() {
        assertEquals(16, MascotShapes.all.size)
        assertEquals(8, MascotShapes.potion.size)
        assertEquals(10, MascotPalette.all.size)
        assertEquals("flask", MascotShapes.byId("nope").id)
        assertEquals("ink", MascotPalette.byId("nope").id)
        assertEquals(MascotState.Starting, MascotStates.fromId("queued"))
        assertEquals(MascotState.Done, MascotStates.fromId("success"))
        assertEquals(MascotState.WaitingPermission, MascotStates.fromId("waiting_permission"))
    }

    @Test fun keyframesScaleWithAmplitude() {
        near(MascotAnims.bob.sample(0.5f, amp = 0.4f).ty, -2.4f * 0.4f)
        near(MascotAnims.breathe.sample(0.5f, amp = 0.5f).sy, 1f + 0.03f * 0.5f)
        near(MascotAnims.blink.sample(0.5f).sy, 0.08f)
    }

    @Test fun delayedLoopIsInactiveBeforeItsDelayAndOneShotsHoldTheirEnds() {
        assertNull(MascotAnims.breathe.at(760).sampleAt(500f, still, 1f))
        near(MascotAnims.spark.at().sampleAt(-10f, still, 1f)!!.sx, 0f)
        near(MascotAnims.hop.at().sampleAt(5000f, still, 1f)!!.ty, 0f)
        // done: hopSquash until 760 ms, then breathe takes over
        val done = MascotStateSpecs.of(MascotState.Done).breathe
        near(done.sampleStack(760f + 2100f, still, { 1f }).sy, 1.03f)
    }

    @Test fun reducedMotionFreezesLayersButKeepsOverlaysStatic() {
        val m = sampleMotion(MascotStateSpecs.of(MascotState.Running), 1234f, 1234f, still, SizeTier.of(40f), reduced = true)
        assertEquals(Xf.Identity, m.bob)
        near(m.overlay(MascotOverlay.Bubbles)[1].ty, -13f)
    }

    @Test
    fun leyendoMiraALaIzquierdaYGiraEnProfundidad() {
        val tier = SizeTier.of(44f)
        val yaws = listOf(0f, 1300f, 2600f, 3900f).map {
            sampleMotion(MascotStateSpecs.of(MascotState.Reading), it, it, still, tier, reduced = false).yaw
        }
        assertTrue(yaws.all { it < -10f }, "$yaws")
        assertTrue(yaws.max() - yaws.min() > 3f, "should keep turning: $yaws")
        near(sampleMotion(MascotStateSpecs.of(MascotState.Reading), 0f, 0f, still, tier, reduced = true).yaw, 0f)
    }
}
