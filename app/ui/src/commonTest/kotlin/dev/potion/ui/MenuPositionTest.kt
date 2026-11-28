package dev.potion.ui

import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntRect
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import dev.potion.ui.components.AnchoredMenuPosition
import kotlin.test.Test
import kotlin.test.assertEquals

class MenuPositionTest {
    private val p = AnchoredMenuPosition(gap = 4, margin = 8)
    private val window = IntSize(400, 800)
    private fun at(anchor: IntRect, popup: IntSize) = p.calculatePosition(anchor, window, LayoutDirection.Ltr, popup)

    @Test
    fun pieDelMovilPegaElMenuJustoEncimaDeSuEtiqueta() {
        // El chip del pie a 20 px del borde inferior: Material lo mandaba muy arriba; aquí va pegado.
        val chip = IntRect(left = 250, top = 750, right = 380, bottom = 780)
        assertEquals(IntOffset(100, 750 - 4 - 300), at(chip, IntSize(280, 300)))
    }

    @Test
    fun debajoSiCabeYNuncaFueraDeLaVentana() {
        assertEquals(IntOffset(8, 64), at(IntRect(0, 30, 100, 60), IntSize(280, 300)))
        // Más alto que la ventana: se queda en el margen de arriba.
        assertEquals(8, at(IntRect(250, 400, 380, 430), IntSize(280, 900)).y)
    }
}
