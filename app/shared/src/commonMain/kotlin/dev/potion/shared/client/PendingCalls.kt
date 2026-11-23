package dev.potion.shared.client

import dev.potion.shared.protocol.HubMessage
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.JsonElement

/** Error que el hub devolvió para una petición (`error { replyTo, code, message }`). */
class HubError(val code: String, override val message: String) : Exception(message)

/** El hub no está conectado, o la conexión se cayó antes de la respuesta. */
class HubUnavailable(message: String) : Exception(message)

/** Correlaciona cada petición con su `ack` o `error` por id. */
internal class PendingCalls {
    private val mutex = Mutex()
    private val waiting = mutableMapOf<String, CompletableDeferred<JsonElement>>()
    private var next = 0L

    suspend fun open(): Pair<String, CompletableDeferred<JsonElement>> = mutex.withLock {
        val id = "a${++next}"
        val d = CompletableDeferred<JsonElement>()
        waiting[id] = d
        id to d
    }

    suspend fun forget(id: String) = mutex.withLock { waiting.remove(id) }

    /** Devuelve true si el mensaje era la respuesta a una petición abierta. */
    suspend fun complete(message: HubMessage): Boolean {
        val (id, outcome) = when (message) {
            is HubMessage.Ack -> message.replyTo to Result.success(message.result)
            is HubMessage.Error -> (message.replyTo ?: return false) to Result.failure(HubError(message.code, message.message))
            else -> return false
        }
        val d = mutex.withLock { waiting.remove(id) } ?: return false
        outcome.fold({ d.complete(it) }, { d.completeExceptionally(it) })
        return true
    }

    suspend fun failAll(reason: String) {
        val all = mutex.withLock { waiting.values.toList().also { waiting.clear() } }
        all.forEach { it.completeExceptionally(HubUnavailable(reason)) }
    }
}
