package dev.potion.ui.chat

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import dev.potion.shared.data.AttachmentRepository
import dev.potion.shared.data.AttachmentTarget
import dev.potion.shared.protocol.AttachmentInfo
import dev.potion.shared.protocol.AttachmentKind
import dev.potion.shared.protocol.AttachmentRejection
import dev.potion.shared.protocol.attachmentKindOf
import dev.potion.shared.protocol.validateAttachments
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlin.uuid.Uuid

/** Un chip del compositor: lo elegido, con su subida (estados 18-20 del feature map). */
data class DraftAttachment(
    val key: String,
    val name: String,
    val mime: String,
    val size: Long,
    val kind: AttachmentKind,
    val uri: String,
    val uploaded: AttachmentInfo? = null,
    val uploading: Boolean = false,
    val error: String? = null,
)

/** Aviso de una línea sobre la banda de chips (estados 22-24). Se descarta al elegir de nuevo o al quitar. */
sealed interface AttachmentNotice {
    data class Limit(val message: String) : AttachmentNotice
    data object UnsupportedType : AttachmentNotice
    data object NodeUnsupported : AttachmentNotice
}

/**
 * Borrador de adjuntos del compositor (común a chat con sesión y chat nuevo).
 * Valida el lote entero antes de subir nada (todo o nada) y el envío espera con [canSend].
 */
class AttachmentsState(
    private val repo: AttachmentRepository,
    private val reader: AttachmentReader,
    private val scope: CoroutineScope,
    target: AttachmentTarget,
) {
    var target: AttachmentTarget = target
    var items by mutableStateOf(emptyList<DraftAttachment>())
        private set
    var notice by mutableStateOf<AttachmentNotice?>(null)
        private set

    private var seq = 0

    /** Ids ya subidos, para `session.send`/`session.start` (estados 21, 29). */
    val uploadedIds: List<String> get() = items.mapNotNull { it.uploaded?.id }

    /** El envío espera a que terminen las subidas y se bloquea con errores (estados 19-20). */
    val canSend: Boolean get() = items.none { it.uploading || it.error != null }

    fun add(files: List<PickedFile>) {
        notice = null
        if (files.isEmpty()) return
        val live = items.filter { it.error == null }
        val problem = validateAttachments(
            live.sumOf { it.size }, live.size,
            files.map { Triple(it.name, it.mime, it.size) },
        )
        if (problem != null) {
            notice = when (problem) {
                is AttachmentRejection.MessageLimit -> AttachmentNotice.Limit(problem.message)
                is AttachmentRejection.TooLarge -> AttachmentNotice.Limit(problem.message)
                AttachmentRejection.UnsupportedType -> AttachmentNotice.UnsupportedType
            }
            return
        }
        files.forEach { f ->
            val kind = attachmentKindOf(f.mime, f.name) ?: return@forEach
            val key = "a${seq++}"
            items += DraftAttachment(key, f.name, f.mime, f.size, kind, f.uri, uploading = true)
            scope.launch {
                try {
                    val bytes = reader.read(f.uri)
                    val info = repo.upload(target, f.name, f.mime, bytes)
                    items = items.map { if (it.key == key) it.copy(uploaded = info, uploading = false) else it }
                } catch (e: Exception) {
                    items = items.map { if (it.key == key) it.copy(uploading = false, error = e.message?.take(160) ?: "Upload failed") else it }
                }
            }
        }
    }

    fun retry(key: String) {
        notice = null
        val item = items.firstOrNull { it.key == key } ?: return
        items = items.map { if (it.key == key) it.copy(error = null, uploading = true) else it }
        scope.launch {
            try {
                val bytes = reader.read(item.uri)
                val info = repo.upload(target, item.name, item.mime, bytes)
                items = items.map { if (it.key == key) it.copy(uploaded = info, uploading = false) else it }
            } catch (e: Exception) {
                items = items.map { if (it.key == key) it.copy(uploading = false, error = e.message?.take(160) ?: "Upload failed") else it }
            }
        }
    }

    fun remove(key: String) {
        items = items.filterNot { it.key == key }
        if (items.none { it.error != null }) notice = null
    }

    /** Tras un envío con éxito: los subidos salen del compositor (quedan en el transcript del hub). */
    fun markSent() {
        items = items.filter { it.uploaded == null }
        notice = null
    }

    fun dismissNotice() {
        notice = null
    }
}

@Composable
fun rememberAttachments(target: AttachmentTarget, repo: AttachmentRepository, reader: AttachmentReader = rememberAttachmentReader()): AttachmentsState {
    val scope = rememberCoroutineScope()
    val state = remember { AttachmentsState(repo, reader, scope, target) }
    state.target = target
    return state
}

/** Borrador de un chat nuevo: el `draftId` se crea al abrirse el compositor (estado 29). */
@Composable
fun rememberNewChatAttachments(projectDir: String?, repo: AttachmentRepository, reader: AttachmentReader = rememberAttachmentReader()): AttachmentsState {
    val draftId = remember { Uuid.random().toString() }
    return rememberAttachments(AttachmentTarget.Draft(draftId, projectDir), repo, reader)
}
