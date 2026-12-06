package dev.potion.shared.client

/** Dónde está el hub y con qué token se entra. */
data class HubEndpoint(val url: String, val token: String)

/** Máquina de estados de la conexión con el hub. */
sealed interface ConnectionState {
    /** Todavía no hay hub emparejado. */
    data object NotPaired : ConnectionState
    data class Connecting(val attempt: Int) : ConnectionState
    data class Connected(val hubVersion: String, val potionVersion: String? = null, val capabilities: Set<String> = emptySet()) : ConnectionState
    /** Se cayó o no se pudo conectar; se reintenta sola. */
    data class Disconnected(val reason: String, val retryInMs: Long) : ConnectionState
    /** El hub rechazó el token: no se reintenta hasta emparejar de nuevo. */
    data object Unauthorized : ConnectionState
}

/** Espera exponencial entre reintentos: 1 s, 2 s, 4 s… hasta [maxMs]. */
class Backoff(private val baseMs: Long = 1_000, private val maxMs: Long = 30_000) {
    fun delayFor(attempt: Int): Long = (baseMs shl (attempt - 1).coerceIn(0, 20)).coerceAtMost(maxMs)
}

/** Guarda el último `seq` visto, para pedir el replay al reconectar. */
interface SeqStore {
    fun load(): Long?
    fun save(seq: Long)
}

class InMemorySeqStore(private var seq: Long? = null) : SeqStore {
    override fun load() = seq
    override fun save(seq: Long) { this.seq = seq }
}
