package dev.potion.ui.mascot

import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class MascotExpressivenessTest {
    private fun input(cue: MascotCue? = null, look: MascotLook? = null, expression: MascotExpression? = null, reduced: Boolean = false) =
        MascotInput(MascotShapes.byId("circle"), MascotPalette.byId("teal"), MascotState.Idle, SizeTier.of(72f), dark = true, reducedMotion = reduced, expression, look, cue)

    @Test fun enfadadoBajaElParpadoPorElLadoDeLaNariz() {
        val angry = MascotFaces.of(MascotExpression.Angry).left
        val clip = lidClip(angry, inner = 1f).getBounds()
        // La recta del párpado del ojo izquierdo baja hacia la derecha (la nariz): su punto más alto queda a la izquierda.
        assertTrue(angry.tilt > 0f && angry.lid > 0f)
        assertTrue(clip.top < -EyeGlyphs.RY + EyeGlyphs.RY * 2 * angry.lid)
        val sad = MascotFaces.of(MascotExpression.Sad).left
        assertTrue(sad.tilt < 0f, "triste: el párpado baja por fuera")
    }

    @Test fun unAtaqueHaciaLaIzquierdaSeReflejaYUnGolpeEmpujaAlLadoContrario() {
        val lunge = MascotActions.of(MascotAction.Lunge)
        val right = sampleAction(lunge, lunge.durationMs * 0.45f, toward = 1, amp = 1f)!!
        val left = sampleAction(lunge, lunge.durationMs * 0.45f, toward = -1, amp = 1f)!!
        assertTrue(right.xf.tx > 15f)
        assertEquals(-right.xf.tx, left.xf.tx)
        // Golpe que viene de la izquierda (toward = −1): sale despedida a la derecha.
        val hit = sampleAction(MascotActions.of(MascotAction.Hit), 100f, toward = -1, amp = 1f)!!
        assertTrue(hit.xf.tx > 0f)
        assertNull(sampleAction(lunge, lunge.durationMs + 1f, 1, 1f), "terminada, no hay muestra")
    }

    @Test fun lasAccionesCambianDeCaraYSacanSusEfectosEnSuMomento() {
        val hit = MascotActions.of(MascotAction.Hit)
        val early = sampleAction(hit, 100f, 1, 1f)!!
        assertEquals(MascotExpression.Dizzy, early.expression)
        assertTrue(MascotEffect.Impact in early.effects)
        val late = sampleAction(hit, 1000f, 1, 1f)!!
        assertEquals(MascotExpression.Angry, late.expression)
        assertTrue(MascotEffect.Impact !in late.effects)
    }

    @Test fun enLaPeleaElGolpeLlegaJustoDespuesDelAtaqueDeLaOtra() {
        val s = MascotDuos.of(MascotDuo.Fight).steps
        val lunges = s.filter { it.action == MascotAction.Lunge }
        assertEquals(2, lunges.size)
        lunges.forEach { l ->
            val hit = s.single { it.action == MascotAction.Hit && it.atMs > l.atMs && it.atMs - l.atMs < 600 }
            assertTrue(hit.who != l.who)
        }
    }

    @Test fun pedirUnaAccionLaReproduceYCambiarElIdLaRepite() {
        val a = MascotAnimator(Random(1))
        val cue = MascotCue(MascotAction.Jump, id = 1)
        a.frame(0, input(cue))
        val mid = a.frame(400, input(cue))
        assertTrue(mid.action.xf.ty < -10f, "a mitad del salto está arriba")
        assertEquals(0f, a.frame(2000, input(cue)).action.xf.ty, "terminado, vuelve al suelo")
        a.frame(2010, input(cue.copy(id = 2)))
        assertTrue(a.frame(2400, input(cue.copy(id = 2))).action.xf.ty < -10f, "con otro id salta otra vez")
    }

    @Test fun conMovimientoReducidoLaAccionCambiaLaCaraPeroNoMueveNiSacaEfectos() {
        val a = MascotAnimator(Random(1))
        val cue = MascotCue(MascotAction.Hit, id = 1)
        a.frame(0, input(cue, reduced = true))
        val f = a.frame(100, input(cue, reduced = true))
        assertEquals(Xf.Identity, f.action.xf)
        assertTrue(f.action.effects.isEmpty())
        assertEquals(1f, f.eyes.left.alpha[EyeGlyph.Cross], "pero se marea: ojos en X")
    }

    @Test fun siLaPantallaFijaLaMiradaLaCabezaGiraHaciaAhiSinElVaivenDelReposo() {
        val a = MascotAnimator(Random(1))
        a.frame(0, input(look = MascotLook(1f, 0f)))
        val f = a.frame(5000, input(look = MascotLook(1f, 0f)))
        assertEquals(30f, f.action.yaw, 0.01f)
        assertTrue(f.eyes.lookX > 0f)
        val up = MascotAnimator(Random(1)).also { it.frame(0, input(look = MascotLook(0f, -1f))) }.frame(5000, input(look = MascotLook(0f, -1f)))
        assertTrue(up.action.pitch > 0f, "mirar arriba levanta la cabeza")
        assertNotNull(up)
    }

    @Test fun unaCaraForzadaSustituyeALaDelEstado() {
        val a = MascotAnimator(Random(1))
        a.frame(0, input(expression = MascotExpression.Wink))
        val f = a.frame(500, input(expression = MascotExpression.Wink))
        assertEquals(1f, f.eyes.left.alpha[EyeGlyph.Happy])
        assertEquals(1f, f.eyes.right.alpha[null])
    }
}
