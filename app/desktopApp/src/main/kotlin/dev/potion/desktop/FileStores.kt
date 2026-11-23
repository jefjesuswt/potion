package dev.potion.desktop

import dev.potion.shared.EndpointStore
import dev.potion.shared.client.HubEndpoint
import dev.potion.shared.client.SeqStore
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.File
import java.nio.file.Files
import java.nio.file.attribute.PosixFilePermissions

/** Guarda el emparejamiento en ~/.config/potion (permisos 0600: el token da acceso al hub). */
class FileEndpointStore(private val file: File) : EndpointStore {
    @Serializable private data class Saved(val url: String, val token: String)

    override fun load(): HubEndpoint? = runCatching {
        Json.decodeFromString(Saved.serializer(), file.readText()).let { HubEndpoint(it.url, it.token) }
    }.getOrNull()

    override fun save(endpoint: HubEndpoint) = writePrivate(file, Json.encodeToString(Saved.serializer(), Saved(endpoint.url, endpoint.token)))

    override fun clear() {
        file.delete()
    }
}

class FileSeqStore(private val file: File) : SeqStore {
    private var cached: Long? = runCatching { file.readText().trim().toLong() }.getOrNull()
    override fun load() = cached
    override fun save(seq: Long) {
        cached = seq
        writePrivate(file, seq.toString())
    }
}

internal fun writePrivate(file: File, text: String) {
    file.parentFile.mkdirs()
    val tmp = File(file.parentFile, file.name + ".tmp")
    tmp.writeText(text)
    runCatching { Files.setPosixFilePermissions(tmp.toPath(), PosixFilePermissions.fromString("rw-------")) }
    tmp.renameTo(file)
}
