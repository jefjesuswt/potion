package dev.potion.ui.chat

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.toComposeImageBitmap
import java.awt.FileDialog
import java.awt.Frame
import java.io.File
import javax.imageio.ImageIO

private object DesktopAttachmentReader : AttachmentReader {
    override suspend fun read(uri: String): ByteArray = File(uri).readBytes()

    override fun thumbnail(uri: String): ImageBitmap? = runCatching {
        val img = ImageIO.read(File(uri)) ?: return null
        val scale = 96.0 / maxOf(img.width, img.height).coerceAtLeast(1)
        val w = maxOf(1, (img.width * scale).toInt())
        val h = maxOf(1, (img.height * scale).toInt())
        val small = java.awt.image.BufferedImage(w, h, java.awt.image.BufferedImage.TYPE_INT_ARGB)
        val g = small.createGraphics()
        g.drawImage(img, 0, 0, w, h, null)
        g.dispose()
        small.toComposeImageBitmap()
    }.getOrNull()
}

@Composable
actual fun rememberAttachmentReader(): AttachmentReader = remember { DesktopAttachmentReader }

private fun mimeOf(file: File): String = when (file.extension.lowercase()) {
    "png" -> "image/png"
    "jpg", "jpeg" -> "image/jpeg"
    "webp" -> "image/webp"
    "gif" -> "image/gif"
    "svg" -> "image/svg+xml"
    "pdf" -> "application/pdf"
    "md", "markdown", "txt", "text", "csv", "log" -> "text/plain"
    else -> "application/octet-stream"
}

@Composable
actual fun rememberAttachmentPicker(onPicked: (List<PickedFile>) -> Unit): (() -> Unit)? = remember {
    {
        val dialog = FileDialog(null as Frame?, "Attach", FileDialog.LOAD)
        dialog.isMultipleMode = true
        dialog.isVisible = true
        onPicked(dialog.files.map { f -> PickedFile(f.absolutePath, f.name, mimeOf(f), f.length().coerceAtLeast(0)) })
    }
}
