package dev.potion.android.bridge

import android.app.Activity
import android.net.Uri
import android.provider.OpenableColumns
import dev.potion.shared.PotionGraph
import dev.potion.shared.data.AttachmentTarget
import dev.potion.shared.protocol.AttachmentInfo
import dev.potion.shared.protocol.AttachmentRejection
import dev.potion.shared.protocol.validateAttachments
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

/**
 * `pick_files` (docs/web-migration.md §1.4): lee los `content://` elegidos y
 * sube cada uno por `POST /attachments` con el token del emparejamiento.
 */
/** Error de preflight con el testid y el texto del feature map. */
internal class AttachmentRejectionException(val testid: String, val text: String) : Exception("$testid|$text")

private data class PickedFile(val name: String, val mime: String, val bytes: ByteArray)

internal fun uploadAttachments(
    activity: Activity,
    graph: PotionGraph,
    uris: List<Uri>,
    sessionId: String?,
    draftId: String?,
    existingCount: Int,
    existingBytes: Long,
    onDone: (Result<List<AttachmentInfo>>) -> Unit,
) {
    val target = if (sessionId != null) AttachmentTarget.Session(sessionId) else AttachmentTarget.Draft(draftId!!, null)
    graph.scope.launch(Dispatchers.IO) {
        val result = runCatching {
            val picked = uris.map { uri ->
                val bytes = activity.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                    ?: error("Can't read ${uri.lastPathSegment ?: "file"}")
                PickedFile(displayName(activity, uri), activity.contentResolver.getType(uri) ?: "application/octet-stream", bytes)
            }
            // Mismos límites y avisos que el input file de la web (contexto-del-agente.md).
            when (val rejection = validateAttachments(existingBytes, existingCount, picked.map { Triple(it.name, it.mime, it.bytes.size.toLong()) })) {
                is AttachmentRejection.TooLarge -> throw AttachmentRejectionException("attach_limit", rejection.message)
                is AttachmentRejection.MessageLimit -> throw AttachmentRejectionException("attach_limit", rejection.message)
                is AttachmentRejection.UnsupportedType -> throw AttachmentRejectionException("attach_unsupported", "File type not supported")
                null -> Unit
            }
            picked.map { graph.attachments.upload(target, it.name, it.mime, it.bytes) }
        }
        onDone(result)
    }
}

/** Respuesta de `pick_files`: ids y metadatos para los chips de la web. */
internal fun attachmentsJson(infos: List<AttachmentInfo>): String {
    val files = JSONArray(infos.map {
        JSONObject().put("id", it.id).put("name", it.name).put("size", it.size).put("mime", it.mime).put("kind", it.kind.name.lowercase())
    })
    return JSONObject().put("ids", JSONArray(infos.map { it.id })).put("files", files).toString()
}

private fun displayName(activity: Activity, uri: Uri): String =
    activity.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
        if (c.moveToFirst()) c.getString(0)?.takeIf { it.isNotBlank() } else null
    } ?: uri.lastPathSegment ?: "file"
