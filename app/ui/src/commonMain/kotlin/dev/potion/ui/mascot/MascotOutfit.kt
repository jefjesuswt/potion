package dev.potion.ui.mascot

import androidx.compose.ui.graphics.Color

/** Sombrero de la mascota. Cada rol lleva uno por defecto (ver PersonaLooks); None = cabeza al aire. */
enum class MascotHat { None, HardHat, Captain, Detective, GradCap, Crown, Wizard, Beanie }

/** Prenda al cuello, para comparar con los sombreros. */
enum class MascotNeckwear { None, Bowtie, Tie, Scarf }

/** Lo que lleva puesto una mascota. */
data class MascotOutfit(val hat: MascotHat = MascotHat.None, val neck: MascotNeckwear = MascotNeckwear.None) {
    companion object { val None = MascotOutfit() }
}

/** Una capa de un accesorio: un trazo SVG relleno (o con borde si [stroke] > 0) en su color. */
internal data class OutfitLayer(val d: String, val color: Color, val stroke: Float = 0f)

/**
 * El dibujo de cada accesorio, en un espacio propio de 40 de ancho centrado en x = 0.
 * Sombreros: y = 0 es el ala (donde apoya en la cabeza) y crecen hacia arriba (y negativa).
 * Prendas: y = 0 es el nudo y cuelgan hacia abajo.
 */
internal object OutfitArt {
    const val WIDTH = 40f

    private val yellow = Color(0xFFFFC21A)
    private val yellowDark = Color(0xFFE09A00)
    private val white = Color(0xFFF7F7F2)
    private val navy = Color(0xFF233A6B)
    private val black = Color(0xFF1E2028)
    private val gold = Color(0xFFF2B634)
    private val tweed = Color(0xFFA0703F)
    private val tweedDark = Color(0xFF6F4A27)
    private val purple = Color(0xFF5B46C9)
    private val red = Color(0xFFE0444E)
    private val redDark = Color(0xFFB02E39)

    fun hat(h: MascotHat): List<OutfitLayer> = when (h) {
        MascotHat.None -> emptyList()
        // Casco de obra: cúpula, cresta y visera.
        MascotHat.HardHat -> listOf(
            OutfitLayer("M-16 0A16 16 0 0 1 16 0Z", yellow),
            OutfitLayer("M-3 -15.6Q0 -16.4 3 -15.6V-1H-3Z", yellowDark),
            OutfitLayer("M-21 -2.5H21Q23 -2.5 22 0.5Q21.5 2.5 19 2.5H-19Q-21.5 2.5 -22 0.5Q-23 -2.5 -21 -2.5Z", yellowDark),
        )
        // Gorra de capitán: copa blanca, cinta azul, visera negra e insignia dorada.
        MascotHat.Captain -> listOf(
            OutfitLayer("M-15 -5Q-22 -15 -12 -18Q0 -21 12 -18Q22 -15 15 -5Z", white),
            OutfitLayer("M-15 -6.5H15V0.5H-15Z", navy),
            OutfitLayer("M-15 0Q0 7 15 0Q0 3 -15 0Z", black),
            OutfitLayer("M0 -15.5L1.6 -12.6L4.6 -12.2L2.4 -10.1L3 -7L0 -8.5L-3 -7L-2.4 -10.1L-4.6 -12.2L-1.6 -12.6Z", gold),
        )
        // Gorra de detective: cúpula de tweed con visera delante y detrás, cuadros y lazo arriba.
        MascotHat.Detective -> listOf(
            OutfitLayer("M-16 0Q-23 1 -25 5Q-17 5 -11 1Z M16 0Q23 1 25 5Q17 5 11 1Z", tweedDark),
            OutfitLayer("M-16 0A16 15 0 0 1 16 0Z", tweed),
            OutfitLayer("M-8 -13V0 M8 -13V0 M-15 -6H15", tweedDark, stroke = 1.4f),
            OutfitLayer("M0 -15Q-5 -20 -6 -15Q-5 -12 0 -15Q5 -20 6 -15Q5 -12 0 -15Z", tweedDark),
        )
        // Birrete: gorro, tabla en perspectiva y borla.
        MascotHat.GradCap -> listOf(
            OutfitLayer("M-13 0V-9Q0 -12 13 -9V0Q0 3 -13 0Z", black),
            OutfitLayer("M0 -21L24 -13L0 -6L-24 -13Z", black),
            OutfitLayer("M0 -13.5Q12 -12 17 -10V-1", gold, stroke = 1.6f),
            OutfitLayer("M15 -2H19L20 3H14Z", gold),
        )
        // Corona: tres puntas con joyas.
        MascotHat.Crown -> listOf(
            OutfitLayer("M-15 0V-14L-8 -7L0 -17L8 -7L15 -14V0Z", gold),
            OutfitLayer("M-15 -3H15V0H-15Z", yellowDark),
            OutfitLayer("M-2 -10.5A2 2 0 1 0 2 -10.5A2 2 0 1 0 -2 -10.5Z", red),
        )
        // Sombrero de mago (a juego con las pociones): cono doblado, ala y estrellas.
        MascotHat.Wizard -> listOf(
            OutfitLayer("M-13 -1Q-6 -14 -1 -30Q4 -40 12 -35Q4 -30 6 -18Q8 -8 13 -1Z", purple),
            OutfitLayer("M-21 -1.5Q0 -5 21 -1.5Q23 0 21 1.5Q0 4 -21 1.5Q-23 0 -21 -1.5Z", purple),
            OutfitLayer("M-1 -17L0.2 -14.5L3 -14.2L0.9 -12.4L1.5 -9.7L-1 -11.1L-3.5 -9.7L-2.9 -12.4L-5 -14.2L-2.2 -14.5Z", gold),
            OutfitLayer("M4 -26A1.3 1.3 0 1 0 6.6 -26A1.3 1.3 0 1 0 4 -26Z", gold),
        )
        // Gorro de lana con pompón.
        MascotHat.Beanie -> listOf(
            OutfitLayer("M-15 -3A15 14 0 0 1 15 -3Z", red),
            OutfitLayer("M-16 -5H16Q17.5 -5 17.5 -3.5V0.5Q17.5 2 16 2H-16Q-17.5 2 -17.5 0.5V-3.5Q-17.5 -5 -16 -5Z", redDark),
            OutfitLayer("M-4 -18A4 4 0 1 0 4 -18A4 4 0 1 0 -4 -18Z", white),
        )
    }

    fun neck(n: MascotNeckwear): List<OutfitLayer> = when (n) {
        MascotNeckwear.None -> emptyList()
        MascotNeckwear.Bowtie -> listOf(
            OutfitLayer("M0 0L-9 -5.5Q-11.5 0 -9 5.5Z M0 0L9 -5.5Q11.5 0 9 5.5Z", red),
            OutfitLayer("M-2.6 0A2.6 2.6 0 1 0 2.6 0A2.6 2.6 0 1 0 -2.6 0Z", redDark),
        )
        MascotNeckwear.Tie -> listOf(
            OutfitLayer("M-2.2 2L-4 14L0 18L4 14L2.2 2Z", navy),
            OutfitLayer("M-3.5 -2.5H3.5L2.5 2.5H-2.5Z", navy),
        )
        MascotNeckwear.Scarf -> listOf(
            OutfitLayer("M-20 -3Q0 3 20 -3V3Q0 9 -20 3Z", red),
            OutfitLayer("M8 3L14 3L15 15L9 15Z", redDark),
        )
    }
}
