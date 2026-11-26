package dev.potion.ui.browser

import androidx.compose.foundation.Image
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.IntSize
import dev.potion.shared.data.BrowserRepository
import dev.potion.shared.protocol.BrowserMousePayload
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.jetbrains.compose.resources.decodeToImageBitmap
import kotlin.io.encoding.Base64
import kotlin.io.encoding.ExperimentalEncodingApi

/** El hub corta los fotogramas 60 s después del último `browser.watch`: se renueva antes. */
private const val WATCH_RENEW_MS = 20_000L

/** Un fotograma ya decodificado y el tamaño de página (px CSS) que muestra. */
class LiveFrame(val image: ImageBitmap, val width: Double, val height: Double)

/**
 * La página en vivo de un navegador del hub (docs/decisions/0040): pinta sus fotogramas, pide `browser.watch`
 * al tamaño de la vista (en dp, que la página usa como px CSS) y manda toques y arrastres (scroll) a la página.
 */
@OptIn(ExperimentalEncodingApi::class)
@Composable
fun LiveScreen(repo: BrowserRepository, modifier: Modifier = Modifier, tag: String = "browser_screen") {
    var frame by remember(repo) { mutableStateOf<LiveFrame?>(null) }
    var size by remember { mutableStateOf(IntSize.Zero) }
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()

    // Solo el último fotograma: si llegan más rápido de lo que se decodifican, se saltan.
    LaunchedEffect(repo) {
        repo.frames.conflate().collect { f ->
            val image = withContext(Dispatchers.Default) { runCatching { Base64.decode(f.data).decodeToImageBitmap() }.getOrNull() }
            if (image != null) frame = LiveFrame(image, f.width, f.height)
        }
    }
    LaunchedEffect(repo, size) {
        if (size == IntSize.Zero) return@LaunchedEffect
        val (w, h) = with(density) { size.width.toDp().value.toInt().coerceAtLeast(200) to size.height.toDp().value.toInt().coerceAtLeast(150) }
        while (true) {
            runCatching { repo.watch(w, h) }
            delay(WATCH_RENEW_MS)
        }
    }
    DisposableEffect(repo) { onDispose { scope.launch { runCatching { repo.unwatch() } } } }

    fun page(o: Offset): Pair<Double, Double>? {
        val f = frame ?: return null
        if (size.width == 0 || size.height == 0) return null
        return o.x / size.width * f.width to o.y / size.height * f.height
    }

    Box(
        modifier
            .testTag(tag)
            .onSizeChanged { size = it }
            .pointerInput(repo) {
                detectTapGestures { o -> page(o)?.let { (x, y) -> scope.launch { runCatching { repo.tap(x, y) } } } }
            }
            .pointerInput(repo) {
                detectDragGestures { change, drag ->
                    val (x, y) = page(change.position) ?: return@detectDragGestures
                    val scale = frame?.let { it.height / size.height } ?: 1.0
                    scope.launch {
                        runCatching { repo.mouse(BrowserMousePayload(repo.projectDir, "mouseWheel", x, y, deltaX = -drag.x * scale, deltaY = -drag.y * scale)) }
                    }
                }
            },
    ) {
        frame?.let { Image(it.image, null, Modifier.matchParentSize(), contentScale = ContentScale.FillBounds) }
    }
}
