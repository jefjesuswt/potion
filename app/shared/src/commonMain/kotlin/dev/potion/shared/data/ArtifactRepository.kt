package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.Artifact
import dev.potion.shared.protocol.ArtifactLinkPayload
import dev.potion.shared.protocol.ArtifactOpenPayload
import dev.potion.shared.protocol.ArtifactRefPayload
import dev.potion.shared.protocol.ArtifactThumbnail
import dev.potion.shared.protocol.BrowserProjectPayload
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.Requests
import dev.potion.shared.transport.httpBaseOf
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.flow.map

/**
 * Artefactos de todos los proyectos (docs/decisions/0042): galería, vistas previas y el enlace firmado
 * que abre el visor. El navegador compartido de un proyecto es otra cosa: [BrowserRepository].
 */
class ArtifactRepository(private val api: HubApi, private val hubUrl: () -> String?) {
    /** Cada versión nueva que publica un agente. */
    val changes: Flow<Artifact> = api.messages.filterIsInstance<HubMessage.ArtifactChanged>().map { it.artifact }

    /** Los artefactos de [projectDirs] (sin repetir carpetas), la versión más nueva primero. */
    suspend fun list(projectDirs: Collection<String>): List<Artifact> =
        projectDirs.filter { it.isNotBlank() }.distinct()
            .flatMap { dir -> runCatching { api.call(Requests.ArtifactsList, BrowserProjectPayload(dir)) }.getOrDefault(emptyList()) }
            .sortedByDescending { a -> a.versions.lastOrNull()?.createdAt ?: 0 }

    /** null si el hub no pudo hacerla (sin Chromium). */
    suspend fun thumbnail(a: Artifact): ArtifactThumbnail? = api.call(Requests.ArtifactThumbnailReq, ArtifactRefPayload(a.projectDir, a.name))

    /** Lo abre en el visor del hub (`ARTIFACT_VIEWER`, su propio Chromium), para quien no tiene vista web. */
    suspend fun view(a: Artifact) {
        api.call(Requests.ArtifactView, ArtifactOpenPayload(a.projectDir, a.name))
    }

    /** URL absoluta y firmada de la última versión (o de [version]): la abre un WebView sin token. */
    suspend fun url(a: Artifact, version: Int? = null): String {
        val base = httpBaseOf(hubUrl() ?: error("No hub paired."))
        return base + api.call(Requests.ArtifactLinkReq, ArtifactLinkPayload(a.projectDir, a.name, version)).path
    }
}
