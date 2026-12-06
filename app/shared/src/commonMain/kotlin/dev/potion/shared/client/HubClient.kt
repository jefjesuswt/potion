package dev.potion.shared.client

import dev.potion.shared.protocol.Hello
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.HubMessageCodec
import dev.potion.shared.protocol.Presence
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.shared.protocol.Request
import dev.potion.shared.protocol.Requests
import dev.potion.shared.transport.HubSocket
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.withTimeoutOrNull

/** Lo que los repositorios necesitan del hub. Depender de esto (y no de [HubClient]) permite probarlos con un falso. */
interface HubApi {
    val connection: StateFlow<ConnectionState>
    /** Mensajes del hub que no son respuestas: eventos, estados, permisos, cuota, avisos. */
    val messages: Flow<HubMessage>
    suspend fun <P, R> call(request: Request<P, R>, payload: P): R
}

/**
 * Mantiene una conexión autenticada con el hub: hace `hello` (con el último `seq` para el replay),
 * reintenta con espera exponencial y correlaciona cada petición con su respuesta.
 */
class HubClient(
    private val socket: HubSocket,
    private val endpoint: StateFlow<HubEndpoint?>,
    private val seqStore: SeqStore,
    private val scope: CoroutineScope,
    private val backoff: Backoff = Backoff(),
    private val callTimeoutMs: Long = 30_000,
    /** Plataforma que se declara en el `hello` (0051 §2, 0052 §1): "android" o "desktop". */
    private val client: String? = null,
) : HubApi {
    private val _connection = MutableStateFlow<ConnectionState>(ConnectionState.NotPaired)
    override val connection: StateFlow<ConnectionState> = _connection.asStateFlow()

    private val _messages = MutableSharedFlow<HubMessage>(extraBufferCapacity = 1024)
    override val messages: Flow<HubMessage> = _messages.asSharedFlow()

    private val pending = PendingCalls()
    private val retryKick = MutableSharedFlow<Unit>(extraBufferCapacity = 1)
    private var live: HubSocket.Connection? = null
    private var foreground = true
    private var job: Job? = null

    fun start() {
        if (job != null) return
        job = scope.launch { endpoint.collectLatest { ep -> if (ep == null) _connection.value = ConnectionState.NotPaired else keepConnected(ep) } }
    }

    fun stop() {
        job?.cancel()
        job = null
    }

    override suspend fun <P, R> call(request: Request<P, R>, payload: P): R {
        val conn = live ?: throw HubUnavailable("Sin conexión con el hub.")
        return send(conn, request, payload)
    }

    /** Corta la espera entre reintentos y conecta ya. */
    fun retryNow() {
        retryKick.tryEmit(Unit)
    }

    /** La app avisa si está en primer plano: si no lo está, el hub manda push. */
    fun setForeground(value: Boolean) {
        foreground = value
        val conn = live ?: return
        scope.launch { runCatching { send(conn, Requests.ClientPresence, Presence(value)) } }
    }

    /** Si la app está en primer plano, el aviso que llegue se descarta (no hay notificación atrasada). */
    fun isForeground(): Boolean = foreground

    private suspend fun keepConnected(ep: HubEndpoint) {
        var attempt = 0
        while (true) {
            attempt++
            _connection.value = ConnectionState.Connecting(attempt)
            val reason = try {
                runConnection(ep) { attempt = 0 }
            } catch (e: CancellationException) {
                throw e
            } catch (e: HubError) {
                if (e.code == "unauthorized") {
                    _connection.value = ConnectionState.Unauthorized
                    return
                }
                e.message
            } catch (e: Exception) {
                e.message ?: e::class.simpleName ?: "error de red"
            }
            val wait = backoff.delayFor(attempt.coerceAtLeast(1))
            println("HubClient: disconnected from ${ep.url}: $reason")
            _connection.value = ConnectionState.Disconnected(reason, wait)
            withTimeoutOrNull(wait) { retryKick.first() } // "Reintentar ahora" corta la espera
        }
    }

    /** Una conexión completa: devuelve el motivo del cierre. */
    private suspend fun runConnection(ep: HubEndpoint, onAuthenticated: () -> Unit): String {
        val conn = socket.connect(ep.url)
        try {
            return coroutineScope {
                var welcome: HubMessage.Welcome? = null
                val reader = launch {
                    try {
                        conn.incoming.collect { text ->
                            val msg = runCatching { HubMessageCodec.decode(text) }.getOrNull() ?: return@collect
                            if (msg is HubMessage.Welcome) {
                                welcome = msg
                                // El welcome puede llegar después del primer Connected: actualiza las capacidades sin reconectar.
                                val cur = _connection.value
                                if (cur is ConnectionState.Connected) _connection.value = cur.copy(capabilities = msg.capabilities.toSet())
                            }
                            if (msg is HubMessage.Event) msg.envelope.seq?.let { if (it > (seqStore.load() ?: 0)) seqStore.save(it) }
                            if (!pending.complete(msg)) _messages.emit(msg)
                        }
                    } finally {
                        // Sin esto, una petición en vuelo esperaría al timeout aunque la conexión ya no exista.
                        withContext(NonCancellable) { pending.failAll("Se cortó la conexión con el hub.") }
                    }
                }
                send(conn, Requests.Hello, Hello(ep.token, seqStore.load(), client))
                live = conn
                onAuthenticated()
                _connection.value = ConnectionState.Connected(welcome?.hubVersion ?: "?", welcome?.potionVersion, welcome?.capabilities?.toSet() ?: emptySet())
                if (!foreground) runCatching { send(conn, Requests.ClientPresence, Presence(false)) }
                reader.join()
                "El hub cerró la conexión."
            }
        } finally {
            live = null
            withContext(NonCancellable) { runCatching { conn.close() } }
        }
    }

    private suspend fun <P, R> send(conn: HubSocket.Connection, request: Request<P, R>, payload: P): R {
        val (id, answer) = pending.open()
        try {
            conn.send(HubMessageCodec.encodeRequest(request, id, payload))
            val result = withTimeout(callTimeoutMs) { answer.await() }
            return ProtocolJson.decodeFromJsonElement(request.result, result)
        } finally {
            pending.forget(id)
        }
    }
}
