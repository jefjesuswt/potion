package dev.potion.shared.protocol

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Clase de adjunto (docs/decisions/0051, §4): imagen, PDF o texto/código. */
@Serializable
enum class AttachmentKind {
    @SerialName("image") Image,
    @SerialName("pdf") Pdf,
    @SerialName("text") Text,
}

/** Un archivo ya subido con `POST /attachments`, tal como lo devuelve el hub y viaja en `user_message`. */
@Serializable
data class AttachmentInfo(
    val id: String,
    val name: String,
    val mime: String,
    val size: Long,
    val kind: AttachmentKind,
)

/** Límites del contrato (feature map de `docs/features/contexto-del-agente.md`): lo que la app valida antes de subir. */
object AttachmentLimits {
    const val MAX_FILES = 8
    /** MB decimales, como los textos del feature map ("1,2 MB" para 1 200 000 B). */
    const val MAX_TOTAL_BYTES = 40_000_000L
    const val MAX_IMAGE_BYTES = 10_000_000L
    const val MAX_PDF_BYTES = 20_000_000L
    const val MAX_TEXT_BYTES = 2_000_000L

    /** Extensiones de texto y código aceptadas (el hub valida otra vez; aquí solo el filtro previo). */
    val TEXT_EXTENSIONS = setOf(
        "md", "markdown", "txt", "text", "csv", "tsv", "log",
        "kt", "kts", "java", "rs", "ts", "tsx", "js", "jsx", "mjs", "cjs",
        "json", "jsonl", "yaml", "yml", "toml", "xml", "html", "htm", "css", "scss",
        "sh", "bash", "zsh", "py", "rb", "go", "c", "h", "cpp", "hpp", "cs", "swift",
        "sql", "graphql", "proto", "gradle", "properties", "env", "dockerfile", "gitignore",
    )
}

/** Por qué un archivo no se puede adjuntar (el texto que enseña la UI sale del feature map). */
sealed interface AttachmentRejection {
    /** Supera el tope de su clase (lleva el texto ya formateado del feature map). */
    data class TooLarge(val message: String) : AttachmentRejection
    /** Tipo no admitido (SVG, zip, binarios…). */
    data object UnsupportedType : AttachmentRejection
    /** Supera el tope del mensaje (cantidad o total). */
    data class MessageLimit(val message: String) : AttachmentRejection
}

/** Clasifica un archivo por su MIME (y por extensión si el MIME no dice nada útil). Null = no admitido. */
fun attachmentKindOf(mime: String, name: String): AttachmentKind? {
    val m = mime.lowercase().substringBefore(";").trim()
    if (m == "application/pdf") return AttachmentKind.Pdf
    if (m == "image/png" || m == "image/jpeg" || m == "image/webp" || m == "image/gif") return AttachmentKind.Image
    if (m.startsWith("text/")) return AttachmentKind.Text
    // Sin MIME útil (SAF a veces devuelve octet-stream): decide por extensión.
    val ext = name.substringAfterLast('.', "").lowercase()
    if (ext == "pdf") return AttachmentKind.Pdf
    if (ext == "png" || ext == "jpg" || ext == "jpeg" || ext == "webp" || ext == "gif") return AttachmentKind.Image
    if (ext in AttachmentLimits.TEXT_EXTENSIONS) return AttachmentKind.Text
    return null
}

/** Tope por archivo según su clase, con el texto del feature map. */
fun attachmentLimitFor(kind: AttachmentKind): Pair<Long, String> = when (kind) {
    AttachmentKind.Image -> AttachmentLimits.MAX_IMAGE_BYTES to "Max 10 MB per image"
    AttachmentKind.Pdf -> AttachmentLimits.MAX_PDF_BYTES to "Max 20 MB per PDF"
    AttachmentKind.Text -> AttachmentLimits.MAX_TEXT_BYTES to "Max 2 MB per text file"
}

/**
 * Valida un lote nuevo contra lo ya elegido: todo o nada (el feature map no sube nada si algo falla).
 * Devuelve el primer problema (cantidad → total → tipo → tamaño) o null si el lote cabe.
 */
fun validateAttachments(existingBytes: Long, existingCount: Int, files: List<Triple<String, String, Long>>): AttachmentRejection? {
    var total = existingBytes
    var count = existingCount
    for ((name, mime, size) in files) {
        count++
        if (count > AttachmentLimits.MAX_FILES) {
            return AttachmentRejection.MessageLimit("Max ${AttachmentLimits.MAX_FILES} files, 40 MB per message")
        }
        total += size
        if (total > AttachmentLimits.MAX_TOTAL_BYTES) {
            return AttachmentRejection.MessageLimit("Max ${AttachmentLimits.MAX_FILES} files, 40 MB per message")
        }
        val kind = attachmentKindOf(mime, name) ?: return AttachmentRejection.UnsupportedType
        val (max, message) = attachmentLimitFor(kind)
        if (size > max) return AttachmentRejection.TooLarge(message)
    }
    return null
}

/** "1.2 MB", "4 KB", "900 B" (un decimal, sin ceros de más; base 1000 como el feature map). */
fun formatAttachmentSize(bytes: Long): String {
    fun one(v: Double): String {
        val r = kotlin.math.round(v * 10) / 10.0
        return if (r == kotlin.math.floor(r)) r.toLong().toString() else r.toString()
    }
    return when {
        bytes >= 1_000_000 -> "${one(bytes / 1_000_000.0)} MB"
        bytes >= 1_000 -> "${one(bytes / 1_000.0)} KB"
        else -> "$bytes B"
    }
}
