package dev.potion.shared.data

import dev.potion.shared.protocol.AttachmentInfo
import dev.potion.shared.transport.httpBaseOf
import io.ktor.client.HttpClient
import io.ktor.client.request.bearerAuth
import io.ktor.client.request.forms.formData
import io.ktor.client.request.forms.submitFormWithBinaryData
import io.ktor.client.statement.bodyAsText
import io.ktor.http.Headers
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import kotlinx.serialization.json.Json

/**
 * Subida de adjuntos (`POST /attachments`, docs/decisions/0051 §4): multipart con un archivo,
 * `Authorization: Bearer <token>` y exactamente uno de `sessionId` o `draftId` (este último con
 * `projectDir?`). El hub responde el [AttachmentInfo] ya guardado.
 */
fun interface AttachmentHttp {
    suspend fun post(url: String, token: String, fields: Map<String, String>, fileName: String, mime: String, bytes: ByteArray): AttachmentInfo
}

class AttachmentUploadException(message: String) : Exception(message)

/** Campo del archivo en el multipart (contrato con la tarjeta de hub f9756926; si ella usa otro, cambiar aquí). */
const val ATTACHMENT_FORM_FIELD = "file"

class KtorAttachmentHttp(private val client: HttpClient) : AttachmentHttp {
    private val json = Json { ignoreUnknownKeys = true }
    override suspend fun post(url: String, token: String, fields: Map<String, String>, fileName: String, mime: String, bytes: ByteArray): AttachmentInfo {
        val res = client.submitFormWithBinaryData(
            url = url,
            formData = formData {
                fields.forEach { (k, v) -> append(k, v) }
                append(
                    key = ATTACHMENT_FORM_FIELD,
                    value = bytes,
                    headers = Headers.build {
                        append(HttpHeaders.ContentType, mime)
                        append(HttpHeaders.ContentDisposition, "filename=\"$fileName\"")
                    },
                )
            },
        ) { bearerAuth(token) }
        if (res.status != HttpStatusCode.OK && res.status != HttpStatusCode.Created) {
            throw AttachmentUploadException("Upload failed (${res.status.value}): ${res.bodyAsText().take(200)}")
        }
        return json.decodeFromString(AttachmentInfo.serializer(), res.bodyAsText())
    }
}

/** Origen de la subida: sesión existente o borrador de chat nuevo (con la carpeta elegida, si hay). */
sealed interface AttachmentTarget {
    data class Session(val sessionId: String) : AttachmentTarget
    data class Draft(val draftId: String, val projectDir: String?) : AttachmentTarget
}

class AttachmentRepository(
    private val http: AttachmentHttp,
    private val hubUrl: () -> String?,
    private val token: () -> String?,
) {
    suspend fun upload(target: AttachmentTarget, fileName: String, mime: String, bytes: ByteArray): AttachmentInfo {
        val base = httpBaseOf(hubUrl() ?: throw AttachmentUploadException("No hub paired."))
        val tok = token() ?: throw AttachmentUploadException("No hub paired.")
        val fields = when (target) {
            is AttachmentTarget.Session -> mapOf("sessionId" to target.sessionId)
            is AttachmentTarget.Draft -> buildMap {
                put("draftId", target.draftId)
                target.projectDir?.let { put("projectDir", it) }
            }
        }
        val safe = fileName.substringAfterLast('/').substringAfterLast('\\').filter { it >= ' ' }.take(255).ifEmpty { "file" }
        return http.post("$base/attachments", tok, fields, safe, mime, bytes)
    }
}
