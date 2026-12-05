package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.LooseContinueMode
import dev.potion.shared.protocol.LooseContinuePayload
import dev.potion.shared.protocol.LooseHistory
import dev.potion.shared.protocol.LooseHistoryPayload
import dev.potion.shared.protocol.LooseListPayload
import dev.potion.shared.protocol.LooseRuntime
import dev.potion.shared.protocol.LooseRuntimeInfo
import dev.potion.shared.protocol.LooseSession
import dev.potion.shared.protocol.Requests
import dev.potion.shared.protocol.SessionSummary

/** Sesiones sueltas descubiertas en los runtimes locales del hub (`loose.*`, protocolo 0.28.0). */
class LooseSessionRepository(private val api: HubApi) {
    suspend fun runtimes(): List<LooseRuntimeInfo> =
        api.call(Requests.LooseRuntimes, Requests.NoPayload)

    suspend fun list(runtime: LooseRuntime? = null, limit: Int? = null): List<LooseSession> =
        api.call(Requests.LooseList, LooseListPayload(runtime, limit))

    suspend fun history(runtime: LooseRuntime, id: String, limit: Int? = null, offset: Int? = null, nodeId: String? = null): LooseHistory =
        api.call(Requests.LooseHistory, LooseHistoryPayload(runtime, id, limit, offset, nodeId))

    suspend fun continueSession(
        runtime: LooseRuntime,
        id: String,
        mode: LooseContinueMode,
        text: String? = null,
        nodeId: String? = null,
    ): SessionSummary =
        api.call(Requests.LooseContinue, LooseContinuePayload(runtime, id, mode, text?.takeIf { it.isNotBlank() }, nodeId))
}
