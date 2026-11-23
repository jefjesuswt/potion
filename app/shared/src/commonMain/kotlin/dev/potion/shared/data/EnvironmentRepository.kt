package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.FolderListing
import dev.potion.shared.protocol.FsListPayload
import dev.potion.shared.protocol.GithubClonePayload
import dev.potion.shared.protocol.GithubRepo
import dev.potion.shared.protocol.Requests

/** Dónde puede trabajar una sesión: carpetas del equipo del hub y repos de tu GitHub. */
class EnvironmentRepository(private val api: HubApi) {
    /** Carpetas de [path] (null = el home del hub). */
    suspend fun folders(path: String? = null, showHidden: Boolean = false): FolderListing =
        api.call(Requests.FsList, FsListPayload(path, showHidden.takeIf { it }))

    suspend fun githubRepos(): List<GithubRepo> = api.call(Requests.GithubRepos, Requests.NoPayload)

    /** Clona [repo] dentro de [parentDir] y devuelve la carpeta del clon (o la existente). */
    suspend fun clone(repo: String, parentDir: String): String = api.call(Requests.GithubClone, GithubClonePayload(repo, parentDir)).path
}
