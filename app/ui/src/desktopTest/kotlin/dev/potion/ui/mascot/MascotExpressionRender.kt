package dev.potion.ui.mascot

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.jetbrains.skia.EncodedImageFormat
import java.io.ByteArrayInputStream
import java.io.File
import javax.imageio.IIOImage
import javax.imageio.ImageIO
import javax.imageio.ImageTypeSpecifier
import javax.imageio.metadata.IIOMetadataNode
import java.awt.image.BufferedImage
import kotlin.random.Random
import kotlin.test.Test

/**
 * Comprobación visual de las expresiones, los giros y las acciones: PNG y GIF animados en `mascot.out`.
 * Solo corre con -Dmascot.render=true.
 */
class MascotExpressionRender {
    private val out = File(System.getProperty("mascot.out") ?: "build/mascots")
    private val on get() = System.getProperty("mascot.render") == "true"
    private val label = TextStyle(fontSize = 12.sp, color = Color(0xFFDDDDDD))
    private val bg = Color(0xFF111214)

    private fun input(shape: String, color: String, sizeDp: Int, expression: MascotExpression? = null, look: MascotLook? = null, cue: MascotCue? = null, state: MascotState = MascotState.Idle) =
        MascotInput(MascotShapes.byId(shape), MascotPalette.byId(color), state, SizeTier.of(sizeDp.toFloat()), dark = true, reducedMotion = false, expression, look, cue)

    /** Una mascota con su propio animador, dibujada en el instante que diga [time]. */
    @Composable
    private fun Still(animator: MascotAnimator, inp: MascotInput, sizeDp: Int, pad: Float = 1.5f, time: () -> Long) {
        Box(Modifier.size((sizeDp * pad).dp), contentAlignment = Alignment.Center) {
            MascotCanvas(animator, inp, false, MascotUiColors.ring(true), time, Modifier.size(sizeDp.dp))
        }
    }

    private fun png(name: String, w: Int, h: Int, content: @Composable () -> Unit) {
        val scene = ImageComposeScene(w, h, Density(1f)) { content() }
        scene.render(0)
        val img = scene.render(1_000_000_000)
        out.mkdirs()
        File(out, name).writeBytes(img.encodeToData(EncodedImageFormat.PNG)!!.bytes)
        scene.close()
    }

    /** Renderiza [frames] fotogramas cada [stepMs] y los guarda como GIF en bucle. */
    private fun gif(name: String, w: Int, h: Int, frames: Int, stepMs: Long, content: @Composable (time: () -> Long) -> Unit) {
        var now by mutableLongStateOf(0L)
        val scene = ImageComposeScene(w, h, Density(1f)) { content { now } }
        val images = (0 until frames).map { i ->
            now = i * stepMs
            val img = scene.render(i * stepMs * 1_000_000)
            ImageIO.read(ByteArrayInputStream(img.encodeToData(EncodedImageFormat.PNG)!!.bytes))
        }
        scene.close()
        out.mkdirs()
        writeGif(File(out, name), images, stepMs.toInt())
    }

    @Test
    fun expressions() {
        if (!on) return
        val shapes = listOf("circle" to "teal", "flask" to "violet", "triangle" to "orchid", "cloud" to "ember")
        png("expresiones.png", 13 * 96 + 140, shapes.size * 96 + 40) {
            Column(Modifier.background(bg).padding(8.dp)) {
                Row { Box(Modifier.size(120.dp, 22.dp)); MascotExpression.entries.forEach { BasicText(it.name, Modifier.size(96.dp, 22.dp), style = label) } }
                shapes.forEach { (shape, color) ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        BasicText(shape, Modifier.size(120.dp, 22.dp), style = label)
                        MascotExpression.entries.forEach { e ->
                            val inp = input(shape, color, 64, expression = e)
                            val a = MascotAnimator(Random(1)).also { it.frame(0, inp) }
                            Still(a, inp, 64) { 1000 }
                        }
                    }
                }
            }
        }
    }

    @Test
    fun outfits() {
        if (!on) return
        val shapes = listOf("flask" to "violet", "circle" to "teal", "triangle" to "orchid", "hexagon" to "honey", "drop" to "berry", "slime" to "moss", "square" to "azure", "cloud" to "ember")
        val wear = MascotHat.entries.map { MascotOutfit(hat = it) } + MascotNeckwear.entries.drop(1).map { MascotOutfit(neck = it) }
        val names = MascotHat.entries.map { it.name } + MascotNeckwear.entries.drop(1).map { it.name }
        png("sombreros.png", wear.size * 96 + 140, shapes.size * 96 + 40) {
            Column(Modifier.background(bg).padding(8.dp)) {
                Row { Box(Modifier.size(120.dp, 22.dp)); names.forEach { BasicText(it, Modifier.size(96.dp, 22.dp), style = label) } }
                shapes.forEach { (shape, color) ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        BasicText(shape, Modifier.size(120.dp, 22.dp), style = label)
                        wear.forEach { o ->
                            val inp = input(shape, color, 64).copy(outfit = o)
                            val a = MascotAnimator(Random(1)).also { it.frame(0, inp) }
                            Still(a, inp, 64) { 1000 }
                        }
                    }
                }
            }
        }
    }

    /** Los cuatro roles con su sombrero, moviéndose: mirar, saltar, desmayarse, girar. */
    @Test
    fun outfitsMoving() {
        if (!on) return
        val cast = listOf(
            Triple("flask", "violet", MascotHat.Captain), Triple("circle", "teal", MascotHat.HardHat),
            Triple("triangle", "orchid", MascotHat.Detective), Triple("hexagon", "honey", MascotHat.GradCap),
        )
        val acts = listOf(MascotAction.LookAround, MascotAction.Jump, MascotAction.Spin, MascotAction.Laugh)
        gif("sombreros.gif", 4 * 130 + 16, 2 * 150 + 16, frames = 80, stepMs = 40) { time ->
            Column(Modifier.background(bg).padding(8.dp)) {
                listOf(72, 28).forEach { size ->
                    Row {
                        cast.forEachIndexed { i, (shape, color, hat) ->
                            val act = acts[i]
                            Box(Modifier.size(130.dp, 150.dp), contentAlignment = Alignment.Center) {
                                val inp = input(shape, color, size).copy(outfit = MascotOutfit(hat))
                                val a = androidx.compose.runtime.remember { MascotAnimator(Random(3)).also { it.frame(0, inp) } }
                                Still(a, inp.copy(cue = MascotCue(act, time() / MascotActions.of(act).durationMs.toLong().coerceAtLeast(1) + 2)), size) { time() + 1 }
                            }
                        }
                    }
                }
            }
        }
    }

    @Test
    fun headTurns() {
        if (!on) return
        val looks = listOf("front" to MascotLook(0f, 0f), "right" to MascotLook(1f, 0f), "left" to MascotLook(-1f, 0f), "up" to MascotLook(0f, -1f),
            "down" to MascotLook(0f, 1f), "up-right" to MascotLook(0.8f, -0.8f), "down-left" to MascotLook(-0.8f, 0.8f))
        png("giros.png", looks.size * 110 + 20, 160) {
            Row(Modifier.background(bg).padding(8.dp)) {
                looks.forEach { (name, look) ->
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        val inp = input("circle", "azure", 72, look = look)
                        val a = MascotAnimator(Random(2)).also { it.frame(0, inp) }
                        Still(a, inp, 72) { 2000 }
                        BasicText(name, style = label)
                    }
                }
            }
        }
    }

    @Test
    fun actions() {
        if (!on) return
        val cast = listOf("circle" to "teal", "flask" to "violet", "triangle" to "orchid", "hexagon" to "honey", "cloud" to "ember", "square" to "azure", "drop" to "berry")
        val acts = MascotAction.entries
        gif("acciones.gif", 7 * 120 + 16, 2 * 150 + 16, frames = 70, stepMs = 40) { time ->
            Column(Modifier.background(bg).padding(8.dp)) {
                acts.chunked(7).forEach { row ->
                    Row {
                        row.forEachIndexed { i, act ->
                            val (shape, color) = cast[i % cast.size]
                            Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.size(120.dp, 150.dp)) {
                                val inp = input(shape, color, 72, cue = MascotCue(act, 1))
                                val a = androidx.compose.runtime.remember { MascotAnimator(Random(3)).also { it.frame(0, inp) } }
                                // Cada acción se repite según su duración, para verla entera en el bucle.
                                Still(a, inp.copy(cue = MascotCue(act, time() / MascotActions.of(act).durationMs.toLong().coerceAtLeast(1) + 2)), 72) { time() + 1 }
                                BasicText(act.name, style = label)
                            }
                        }
                    }
                }
            }
        }
    }

    @Test
    fun fight() {
        if (!on) return
        val script = MascotDuos.of(MascotDuo.Fight)
        fun cueAt(t: Long, side: Side, toward: Int): MascotCue? {
            val loopT = t % script.loopMs
            val round = t / script.loopMs
            val i = script.steps.indexOfLast { it.who == side && it.atMs <= loopT }
            if (i < 0) return null
            return MascotCue(script.steps[i].action, round * 100 + i, toward)
        }
        gif("pelea.gif", 360, 220, frames = 155, stepMs = 40) { time ->
            Box(Modifier.background(bg).size(360.dp, 220.dp), contentAlignment = Alignment.BottomCenter) {
                // Como MascotDuoScene: cada mascota en su tamaño y algo solapadas, para que el ataque llegue.
                Row(Modifier.padding(bottom = 30.dp), horizontalArrangement = Arrangement.spacedBy((-6).dp), verticalAlignment = Alignment.Bottom) {
                    val l = androidx.compose.runtime.remember { MascotAnimator(Random(5)) }
                    val r = androidx.compose.runtime.remember { MascotAnimator(Random(6)) }
                    val t = time()
                    Still(l, input("circle", "teal", 100, script.leftFace, MascotLook(0.85f, 0.05f), cueAt(t, Side.Left, 1)), 100, pad = 1f) { t }
                    Still(r, input("triangle", "orchid", 100, script.rightFace, MascotLook(-0.85f, 0.05f), cueAt(t, Side.Right, -1)), 100, pad = 1f) { t }
                }
            }
        }
    }

    @Test
    fun playground() {
        if (!on) return
        png("playground.png", 1100, 1500) {
            dev.potion.ui.theme.PotionTheme(dark = true) {
                MascotPlayground(Modifier.background(androidx.compose.material3.MaterialTheme.colorScheme.background))
            }
        }
    }

    private fun writeGif(file: File, frames: List<BufferedImage>, delayMs: Int) {
        val writer = ImageIO.getImageWritersByFormatName("gif").next()
        ImageIO.createImageOutputStream(file).use { stream ->
            writer.output = stream
            writer.prepareWriteSequence(null)
            frames.forEach { img ->
                val rgb = BufferedImage(img.width, img.height, BufferedImage.TYPE_INT_RGB).apply { graphics.drawImage(img, 0, 0, null) }
                val type = ImageTypeSpecifier.createFromRenderedImage(rgb)
                val meta = writer.getDefaultImageMetadata(type, null)
                val fmt = meta.nativeMetadataFormatName
                val root = meta.getAsTree(fmt) as IIOMetadataNode
                fun node(name: String) = (0 until root.length).map { root.item(it) as IIOMetadataNode }.firstOrNull { it.nodeName == name }
                    ?: IIOMetadataNode(name).also { root.appendChild(it) }
                node("GraphicControlExtension").apply {
                    setAttribute("disposalMethod", "none"); setAttribute("userInputFlag", "FALSE")
                    setAttribute("transparentColorFlag", "FALSE"); setAttribute("delayTime", (delayMs / 10).toString()); setAttribute("transparentColorIndex", "0")
                }
                node("ApplicationExtensions").appendChild(IIOMetadataNode("ApplicationExtension").apply {
                    setAttribute("applicationID", "NETSCAPE"); setAttribute("authenticationCode", "2.0")
                    userObject = byteArrayOf(1, 0, 0) // bucle infinito
                })
                meta.setFromTree(fmt, root)
                writer.writeToSequence(IIOImage(rgb, null, meta), null)
            }
            writer.endWriteSequence()
        }
    }
}
