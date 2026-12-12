package dev.potion.android.bridge

import android.app.Activity
import android.net.Uri
import android.provider.OpenableColumns
import dev.potion.shared.PotionGraph
import dev.potion.shared.data.AttachmentTarget
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * `pick_files` (docs/web-migration.md §1.4): lee los `content://` elegidos y
 * sube cada uno por `POST /attachments` con el token del emparejamiento.
 */
internal fun uploadAttachments(
    activity: Activity,
    graph: PotionGraph,
    uris: List<Uri>,
    sessionId: String?,
    draftId: String?,
    onDone: (Result<List<String>>) -> Unit,
) {
    val target = if (sessionId != null) AttachmentTarget.Session(sessionId) else AttachmentTarget.Draft(draftId!!, null)
    graph.scope.launch(Dispatchers.IO) {
        val result = runCatching {
            uris.map { uri ->
                val bytes = activity.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                    ?: error("Can't read ${uri.lastPathSegment ?: "file"}")
                val name = displayName(activity, uri)
                val mime = activity.contentResolver.getType(uri) ?: "application/octet-stream"
                graph.attachments.upload(target, name, mime, bytes).id
            }
        }
        onDone(result)
    }
}

private fun displayName(activity: Activity, uri: Uri): String =
    activity.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
        if (c.moveToFirst()) c.getString(0)?.takeIf { it.isNotBlank() } else null
    } ?: uri.lastPathSegment ?: "file"
