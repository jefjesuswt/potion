package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.MemoryNote
import dev.potion.shared.protocol.PersonaIdPayload
import dev.potion.shared.protocol.Requests
import dev.potion.shared.protocol.SessionDiffPayload
import dev.potion.shared.protocol.SessionIdPayload
import dev.potion.shared.protocol.WorkspaceChanges

/**
 * Lo que el panel derecho consulta bajo demanda: los cambios de la carpeta de una sesión (git),
 * el diff de un archivo y la memoria de una persona. Sin estado: la vista decide cuándo refrescar.
 */
class WorkspaceRepository(private val api: HubApi) {
    suspend fun changes(sessionId: String): WorkspaceChanges = api.call(Requests.SessionChanges, SessionIdPayload(sessionId))

    suspend fun diff(sessionId: String, path: String): String = api.call(Requests.SessionDiff, SessionDiffPayload(sessionId, path)).diff

    suspend fun memory(personaId: String): List<MemoryNote> = api.call(Requests.PersonaMemory, PersonaIdPayload(personaId))
}
