package dev.potion.ui.mascot

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.text.TextStyle
import org.jetbrains.skia.EncodedImageFormat
import java.io.File
import kotlin.random.Random
import kotlin.test.Test

/**
 * Throwaway visual check: renders every shape × state at fixed clock times to PNG.
 * Output dir: system property `mascot.out` (default /tmp/claude-1000). Run with -Dmascot.render=true.
 */
class MascotGridRender {
    private val out = File(System.getProperty("mascot.out") ?: "/tmp/claude-1000")

    @Composable
    private fun Cell(shape: MascotShape, color: String, state: MascotState, sizeDp: Int, t: Long, seed: Int, dark: Boolean = false, primary: Boolean = false, reduced: Boolean = false) {
        val input = MascotInput(shape, MascotPalette.byId(color), state, SizeTier.of(sizeDp.toFloat()), dark, reduced)
        val animator = MascotAnimator(Random(seed)).also { it.frame(0, input) }
        Box(Modifier.size((sizeDp + 28).dp), contentAlignment = Alignment.Center) {
            MascotCanvas(animator, input, primary, MascotUiColors.ring(dark), { t }, Modifier.size(sizeDp.dp))
        }
    }

    private fun render(name: String, w: Int, h: Int, content: @Composable () -> Unit) {
        val scene = ImageComposeScene(w, h, Density(1f)) { content() }
        scene.render(0)
        val img = scene.render(16_000_000)
        out.mkdirs()
        File(out, name).writeBytes(img.encodeToData(EncodedImageFormat.PNG)!!.bytes)
        scene.close()
    }

    private val label = TextStyle(fontSize = 11.sp)
    private val colors = MascotPalette.all.map { it.id }

    @Test
    fun grid() {
        if (System.getProperty("mascot.render") != "true") return
        val times = listOf(300L, 1200L)
        render("mascots-grid.png", 2 * 7 * 76 + 120, 16 * 76 + 40) {
            Row(Modifier.background(Color.White).padding(4.dp)) {
                for (t in times) {
                    Column(Modifier.padding(end = 20.dp)) {
                        BasicText("t = $t ms   idle · starting · running · waiting · error · stopped · done", style = label)
                        MascotShapes.all.forEachIndexed { row, shape ->
                            Row {
                                MascotState.entries.forEachIndexed { col, st ->
                                    Cell(shape, colors[(row + col) % colors.size], st, 48, t, seed = row * 7 + col)
                                }
                            }
                        }
                    }
                }
                Column { MascotShapes.all.forEach { BasicText(it.id, Modifier.size(76.dp).padding(top = 30.dp), style = label) } }
            }
        }
    }

    @Test
    fun sizesAndThemes() {
        if (System.getProperty("mascot.render") != "true") return
        val states = MascotState.entries
        render("mascots-sizes.png", 7 * 124 + 20, 4 * 124 + 60) {
            Column(Modifier.background(Color.White)) {
                for ((dark, sizeDp) in listOf(false to 24, false to 96, true to 40, true to 96)) {
                    Row(Modifier.background(if (dark) Color(0xFF1A1B1E) else Color.White)) {
                        states.forEachIndexed { i, st ->
                            Box(Modifier.size(124.dp), contentAlignment = Alignment.Center) {
                                Cell(MascotShapes.all[(i * 3) % 16], if (i % 2 == 0) "ink" else "teal", st, sizeDp, 900L, i, dark = dark, primary = i == 0 || i == 3)
                            }
                        }
                    }
                }
                Row {
                    states.forEachIndexed { i, st -> Box(Modifier.size(124.dp), contentAlignment = Alignment.Center) { Cell(MascotShapes.byId("flask"), "violet", st, 56, 900L, i, reduced = true) } }
                }
            }
        }
    }
}
