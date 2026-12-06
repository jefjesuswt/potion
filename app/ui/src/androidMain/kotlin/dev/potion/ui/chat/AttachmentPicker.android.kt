package dev.potion.ui.chat

import android.content.ContentResolver
import android.content.Context
import android.database.Cursor
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext

private class AndroidAttachmentReader(private val context: Context) : AttachmentReader {
    override suspend fun read(uri: String): ByteArray =
        context.contentResolver.openInputStream(Uri.parse(uri))?.use { it.readBytes() }
            ?: error("Can't read $uri")

    override fun thumbnail(uri: String): ImageBitmap? = runCatching {
        val resolver = context.contentResolver
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        resolver.openInputStream(Uri.parse(uri))?.use { BitmapFactory.decodeStream(it, null, bounds) }
        val sample = maxOf(1, minOf(bounds.outWidth, bounds.outHeight) / 96)
        val opts = BitmapFactory.Options().apply { inSampleSize = sample }
        resolver.openInputStream(Uri.parse(uri))?.use { BitmapFactory.decodeStream(it, null, opts)?.asImageBitmap() }
    }.getOrNull()
}

@Composable
actual fun rememberAttachmentReader(): AttachmentReader {
    val context = LocalContext.current
    return remember(context) { AndroidAttachmentReader(context.applicationContext) }
}

private fun ContentResolver.describe(uri: Uri): Triple<String, String, Long> {
    var name = uri.lastPathSegment?.substringAfterLast('/') ?: "file"
    var size = 0L
    runCatching {
        query(uri, null, null, null, null)?.use { c: Cursor ->
            val nameIx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            val sizeIx = c.getColumnIndex(OpenableColumns.SIZE)
            if (c.moveToFirst()) {
                if (nameIx >= 0) c.getString(nameIx)?.let { name = it }
                if (sizeIx >= 0) size = c.getLong(sizeIx).coerceAtLeast(0)
            }
        }
    }
    val mime = getType(uri)?.takeIf { it.isNotBlank() } ?: "application/octet-stream"
    return Triple(name, mime, size)
}

@Composable
actual fun rememberAttachmentPicker(onPicked: (List<PickedFile>) -> Unit): (() -> Unit)? {
    val context = LocalContext.current
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        val resolver = context.contentResolver
        onPicked(uris.map { uri ->
            runCatching {
                resolver.takePersistableUriPermission(uri, android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            val (name, mime, size) = resolver.describe(uri)
            PickedFile(uri.toString(), name, mime, size)
        })
    }
    // Sin filtro de tipos: la app valida contra el contrato y enseña el motivo (estados 22-23).
    return { launcher.launch(arrayOf("*/*")) }
}
