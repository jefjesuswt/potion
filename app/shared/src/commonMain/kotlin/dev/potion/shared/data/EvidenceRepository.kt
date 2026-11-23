package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.EvidenceLinkPayload
import dev.potion.shared.protocol.Requests
import dev.potion.shared.transport.HubFiles
import dev.potion.shared.transport.httpBaseOf

/**
 * Archivos de evidencia. El hub da un enlace firmado (15 min); la app lo descarga (imagen, texto)
 * o se lo pasa al visor del sistema (video), que no podría mandar el token del hub.
 */
class EvidenceRepository(private val api: HubApi, private val files: HubFiles, private val hubUrl: () -> String?) {
    /** URL absoluta y firmada del archivo. */
    suspend fun url(cardId: String, evidenceId: String): String {
        val base = httpBaseOf(hubUrl() ?: error("No hub paired."))
        return base + api.call(Requests.EvidenceLink, EvidenceLinkPayload(cardId, evidenceId)).path
    }

    suspend fun bytes(cardId: String, evidenceId: String): ByteArray = files.fetch(url(cardId, evidenceId))
}
