package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.FolderListing
import dev.potion.shared.protocol.FsFilesPayload
import dev.potion.shared.protocol.FsListPayload
import dev.potion.shared.protocol.GithubClonePayload
import dev.potion.shared.protocol.GithubRepo
import dev.potion.shared.protocol.FsHealthPayload
import dev.potion.shared.protocol.RepoHealth
import dev.potion.shared.protocol.Requests
import dev.potion.shared.protocol.RuntimeCommandsPayload
import dev.potion.shared.protocol.SlashCommand

/**
 * Dónde puede trabajar una sesión: carpetas de una máquina y repos de tu GitHub. [nodeId] null = la máquina
 * del hub; con un nodo, carpetas, archivos, salud y comandos se piden a esa máquina (el hub los reenvía).
 */
class EnvironmentRepository(private val api: HubApi, val nodeId: String? = null) {
    /** El mismo repositorio, pero mirando en la máquina [nodeId]. */
    fun forMachine(nodeId: String?): EnvironmentRepository = if (nodeId == this.nodeId) this else EnvironmentRepository(api, nodeId)

    /** Clonar solo se hace en la máquina del hub (`github.clone` no se reenvía a nodos). */
    val canClone: Boolean get() = nodeId == null

    /** Carpetas de [path] (null = el home del hub). */
    suspend fun folders(path: String? = null, showHidden: Boolean = false): FolderListing =
        api.call(Requests.FsList, FsListPayload(path, showHidden.takeIf { it }, nodeId))

    /** Archivos de [dir] (rutas relativas) que encajan con [query], para referenciarlos con @. */
    /** Qué tiene el repo para verificarse solo: harness, linter, tests, feature maps y CI. */
    suspend fun health(dir: String): RepoHealth = api.call(Requests.FsHealth, FsHealthPayload(dir, nodeId))

    suspend fun files(dir: String, query: String): List<String> = api.call(Requests.FsFiles, FsFilesPayload(dir, query, nodeId = nodeId)).files

    /** Comandos de barra que el harness [runtime] entiende en [dir] (los suyos, los del proyecto y los del usuario). */
    suspend fun commands(runtime: String, dir: String): List<SlashCommand> = api.call(Requests.RuntimeCommands, RuntimeCommandsPayload(runtime, dir, nodeId))

    suspend fun githubRepos(): List<GithubRepo> = api.call(Requests.GithubRepos, Requests.NoPayload)

    /** Clona [repo] dentro de [parentDir] y devuelve la carpeta del clon (o la existente). */
    suspend fun clone(repo: String, parentDir: String): String = api.call(Requests.GithubClone, GithubClonePayload(repo, parentDir)).path
}
