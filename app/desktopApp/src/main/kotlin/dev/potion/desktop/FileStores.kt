package dev.potion.desktop

import dev.potion.shared.EndpointStore
import dev.potion.shared.EnvironmentFilter
import dev.potion.shared.EnvironmentFilterStore
import dev.potion.shared.PlayfulMode
import dev.potion.shared.PlayfulModeStore
import dev.potion.shared.ReduceMotionStore
import dev.potion.shared.ThemeMode
import dev.potion.shared.ThemeStore
import dev.potion.shared.client.HubEndpoint
import dev.potion.shared.client.SeqStore
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.File
import java.nio.file.Files
import java.nio.file.StandardCopyOption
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

class FileThemeStore(private val file: File) : ThemeStore {
    override fun load(): ThemeMode = ThemeMode.fromCode(runCatching { file.readText() }.getOrNull())
    override fun save(mode: ThemeMode) = writePrivate(file, mode.code)
}

class FileReduceMotionStore(private val file: File) : ReduceMotionStore {
    override fun load(): Boolean = runCatching { file.readText().trim().lowercase() }.getOrNull() in setOf("1", "true", "on")
    override fun save(reduced: Boolean) = writePrivate(file, if (reduced) "1" else "0")
}

class FilePlayfulModeStore(private val file: File) : PlayfulModeStore {
    override fun load(): PlayfulMode = PlayfulMode.fromCode(runCatching { file.readText() }.getOrNull())
    override fun save(mode: PlayfulMode) = writePrivate(file, mode.code)
}

class FileEnvironmentFilterStore(private val file: File) : EnvironmentFilterStore {
    override fun load(): EnvironmentFilter = EnvironmentFilter.fromCode(runCatching { file.readText() }.getOrNull())
    override fun save(filter: EnvironmentFilter) = writePrivate(file, filter.code)
}

internal fun writePrivate(file: File, text: String) {
    file.parentFile.mkdirs()
    val tmp = File(file.parentFile, file.name + ".tmp")
    tmp.writeText(text)
    runCatching { Files.setPosixFilePermissions(tmp.toPath(), PosixFilePermissions.fromString("rw-------")) }
    // renameTo no reemplaza un archivo existente en Windows: el emparejamiento nuevo se perdía.
    Files.move(tmp.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
}
