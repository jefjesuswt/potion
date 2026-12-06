package dev.potion.ui.chat

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.ImageBitmap

/** Un archivo elegido en el selector nativo, aún sin subir. */
data class PickedFile(val uri: String, val name: String, val mime: String, val size: Long)

/** Lee el contenido y la miniatura de un archivo elegido (SAF en Android, ruta en escritorio). */
interface AttachmentReader {
    suspend fun read(uri: String): ByteArray
    /** Miniatura (~96 px) o null si no es imagen o ya no se puede leer. */
    fun thumbnail(uri: String): ImageBitmap?
}

@Composable
expect fun rememberAttachmentReader(): AttachmentReader

/**
 * Abre el selector nativo de archivos (varios). Null si la plataforma no tiene selector
 * (el botón no se pinta). Sin filtro de tipos: la app valida contra el contrato (estados 22-23).
 */
@Composable
expect fun rememberAttachmentPicker(onPicked: (List<PickedFile>) -> Unit): (() -> Unit)?
