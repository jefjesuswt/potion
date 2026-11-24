package dev.potion.ui.mascot

import kotlin.test.Test
import kotlin.test.assertTrue

class MascotOutfitTest {
    @Test fun elSombreroApoyaEnLaCabezaSinTaparLosOjosEnTodasLasFormas() {
        MascotShapes.all.forEach { s ->
            val a = OutfitAnchors.hat(s)
            val half = OutfitArt.WIDTH / 2f * a.scale
            assertTrue(a.at.y <= s.eyes.y - 15f, "${s.id}: el ala (${a.at.y}) tapa los ojos (${s.eyes.y})")
            assertTrue(a.at.x - half >= 0f && a.at.x + half <= 100f, "${s.id}: el sombrero se sale del lienzo")
            assertTrue(a.scale >= 0.8f, "${s.id}: sombrero demasiado pequeño para leerse")
        }
    }
}
