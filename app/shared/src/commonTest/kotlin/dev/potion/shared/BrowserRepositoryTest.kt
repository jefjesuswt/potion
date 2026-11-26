package dev.potion.shared

import dev.potion.shared.data.BrowserRepository
import dev.potion.shared.protocol.BrowserKeyPayload
import dev.potion.shared.protocol.BrowserMousePayload
import dev.potion.shared.protocol.BrowserState
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.HubMessageCodec
import dev.potion.shared.protocol.ProtocolJson
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.async
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals

class BrowserRepositoryTest {
    @Test fun abrirYTocarLaPaginaMandaLasCoordenadasDelProyecto() = runTest {
        val api = FakeApi()
        api.answers["browser.open"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(BrowserState.serializer(), BrowserState("/p", true, emptyList())))
        val repo = BrowserRepository(api, "/p")
        assertEquals(true, repo.open().running)
        repo.tap(10.0, 20.0)
        repo.key("Enter")
        val mouse = api.payloads.filterIsInstance<BrowserMousePayload>()
        assertEquals(listOf("mousePressed" to 10.0, "mouseReleased" to 10.0), mouse.map { it.type to it.x })
        assertEquals(BrowserKeyPayload("/p", "Enter"), api.payloads.last())
    }

    @Test fun soloLlegaLoDeSuProyectoYLosEventosSeDecodifican() = runTest {
        val api = FakeApi()
        val repo = BrowserRepository(api, "/p")
        val frame = async { repo.frames.first() }
        runCurrent()
        api.messages.emit(HubMessage.BrowserFrame("/otro", "T", "AA", 1.0, 1.0))
        api.messages.emit(HubMessageCodec.decode("""{"type":"browser.frame","ts":1,"payload":{"projectDir":"/p","targetId":"T1","data":"AAAA","width":800,"height":600}}"""))
        assertEquals("T1", frame.await().targetId)
        val changed = HubMessageCodec.decode("""{"type":"browser.changed","ts":1,"payload":{"projectDir":"/p","running":true,"tabs":[{"targetId":"T1","url":"https://google.com/","title":"Google"}],"activeTargetId":"T1","error":null}}""")
        assertEquals("Google", (changed as HubMessage.BrowserChanged).state.tabs.single().title)
    }
}
