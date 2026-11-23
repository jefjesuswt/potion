package dev.potion.desktop

import androidx.compose.ui.graphics.toAwtImage
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import dev.potion.shared.EndpointStore
import dev.potion.shared.client.HubEndpoint
import java.io.File
import javax.imageio.ImageIO

// Ayudas de las pruebas de punta a punta con la UI real y un hub real.

@OptIn(ExperimentalTestApi::class)
fun ComposeUiTest.waitText(text: String, seconds: Long) =
    waitUntil(timeoutMillis = seconds * 1000) { onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty() }

@OptIn(ExperimentalTestApi::class)
fun ComposeUiTest.waitDescription(desc: String, seconds: Long) =
    waitUntil(timeoutMillis = seconds * 1000) { onAllNodesWithContentDescription(desc).fetchSemanticsNodes().isNotEmpty() }

/** Captura la ventana (la primera raíz; las demás son popups: tooltips, menús). */
@OptIn(ExperimentalTestApi::class)
fun ComposeUiTest.shot(dir: File, name: String) {
    val f = File(dir, "$name.png")
    ImageIO.write(onAllNodes(isRoot())[0].captureToImage().toAwtImage(), "png", f)
    println("evidencia: ${f.absolutePath}")
}

/** Los diálogos son otra raíz: se capturan aparte. */
@OptIn(ExperimentalTestApi::class)
fun ComposeUiTest.shotDialog(dir: File, name: String) {
    val f = File(dir, "$name.png")
    ImageIO.write(onNode(isDialog()).captureToImage().toAwtImage(), "png", f)
}

class MemoryEndpoints(private var ep: HubEndpoint?) : EndpointStore {
    override fun load() = ep
    override fun save(endpoint: HubEndpoint) { ep = endpoint }
    override fun clear() { ep = null }
}

/** Captura el último popup abierto (menús, popovers): es la última raíz. */
@OptIn(ExperimentalTestApi::class)
fun ComposeUiTest.shotPopup(dir: File, name: String) {
    val f = File(dir, "$name.png")
    ImageIO.write(onAllNodes(isRoot()).fetchSemanticsNodes().size.let { onAllNodes(isRoot())[it - 1] }.captureToImage().toAwtImage(), "png", f)
}
