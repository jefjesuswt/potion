package dev.potion.shared

import dev.potion.shared.client.ConnectionState
import dev.potion.shared.client.HubApi
import dev.potion.shared.client.HubEndpoint
import dev.potion.shared.client.buildPairingUri
import dev.potion.shared.client.normalizeHubUrl
import dev.potion.shared.client.parsePairingUri
import dev.potion.shared.data.PairingHttp
import dev.potion.shared.data.PairingRepository
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.Request
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class PairingTest {
    @Test
    fun roundTripPairingUriAndJson() {
        val uri = buildPairingUri("ws://100.88.12.5:7317/ws", "tok_1234567890abcdef")
        assertEquals(HubEndpoint("ws://100.88.12.5:7317/ws", "tok_1234567890abcdef"), parsePairingUri(uri))
        assertEquals(
            HubEndpoint("ws://192.168.1.40:7317/ws", "tok_abc"),
            parsePairingUri("""{"url":"http://192.168.1.40:7317","token":"tok_abc"}"""),
        )
        assertNull(parsePairingUri("potion://pair?url=ws://localhost:7317/ws"))
        assertNull(parsePairingUri("not-a-qr"))
    }

    @Test
    fun normalizeHubUrlHandlesSchemesAndPath() {
        assertEquals("ws://100.1.2.3:7317/ws", normalizeHubUrl("100.1.2.3:7317"))
        assertEquals("ws://100.1.2.3:7317/ws", normalizeHubUrl("http://100.1.2.3:7317/"))
        assertEquals("wss://hub.example.ts.net/ws", normalizeHubUrl("https://hub.example.ts.net"))
    }

    @Test
    fun exchangePinUsesHttpBase() = runTest {
        var calledUrl = ""
        var calledPin = ""
        val http = PairingHttp { base, pin ->
            calledUrl = base
            calledPin = pin
            "tok_secret"
        }
        val api = object : HubApi {
            override val connection = MutableStateFlow<ConnectionState>(ConnectionState.NotPaired)
            override val messages = MutableSharedFlow<HubMessage>()
            override suspend fun <Req, Res> call(request: Request<Req, Res>, payload: Req): Res = error("unused")
        }
        val repo = PairingRepository(api, http)
        val ep = repo.exchangePin("100.64.0.1:7317", "123 456")
        assertEquals("http://100.64.0.1:7317", calledUrl)
        assertEquals("123456", calledPin)
        assertEquals(HubEndpoint("ws://100.64.0.1:7317/ws", "tok_secret"), ep)
    }
}
