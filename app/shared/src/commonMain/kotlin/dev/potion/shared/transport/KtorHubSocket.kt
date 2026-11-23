package dev.potion.shared.transport

import io.ktor.client.HttpClient
import io.ktor.client.engine.cio.CIO
import io.ktor.client.plugins.websocket.WebSockets
import io.ktor.client.plugins.websocket.webSocketSession
import io.ktor.websocket.Frame
import io.ktor.websocket.close
import io.ktor.websocket.readText
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.consumeAsFlow
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.flow.map

/** Un solo cliente HTTP (motor CIO, igual en Android y escritorio) para el WebSocket y los archivos. */
internal val potionHttp: HttpClient by lazy {
    HttpClient(CIO) { install(WebSockets) { pingIntervalMillis = 20_000 } }
}

/** WebSocket con Ktor. */
class KtorHubSocket(private val client: HttpClient = potionHttp) : HubSocket {
    override suspend fun connect(url: String): HubSocket.Connection {
        val session = client.webSocketSession(url)
        return object : HubSocket.Connection {
            override val incoming: Flow<String> =
                session.incoming.consumeAsFlow().filterIsInstance<Frame.Text>().map { it.readText() }

            override suspend fun send(text: String) = session.send(Frame.Text(text))

            override suspend fun close() = session.close()
        }
    }
}
