package dev.potion.shared

import dev.potion.shared.protocol.ProtocolJson
import dev.potion.shared.protocol.PushPayload
import dev.potion.shared.protocol.pushChannelId
import kotlinx.serialization.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** Contrato del sobre push (decisión 0052 §2): la app lo interpreta y pinta la notificación local. */
class PushPayloadTest {
    private val json = Json { ignoreUnknownKeys = true }

    @Test fun elSobreMinimoDecodificaYSuTagEsEstable() {
        val p = json.decodeFromString(
            PushPayload.serializer(),
            """{"v":1,"kind":"permission","title":"Kai asks for permission","body":"Bash · x","tag":"req-1","priority":4}""",
        )
        assertEquals("permission", p.kind)
        assertEquals("req-1", p.tag)
        assertEquals("potion_permissions", pushChannelId(p.kind))
    }

    @Test fun cadaAvisoVaASuCanal() {
        assertEquals("potion_permissions", pushChannelId("question"))
        assertEquals("potion_permissions", pushChannelId("plan"))
        assertEquals("potion_errors", pushChannelId("error"))
        assertEquals("potion_errors", pushChannelId("notice"))
        assertEquals("potion_verdicts", pushChannelId("verdict"))
        assertEquals("potion_agent", pushChannelId("turn"))
    }

    @Test fun aceptaTaskIdNuevoYCardIdLegacy() {
        val nuevo = json.decodeFromString(
            PushPayload.serializer(),
            """{"v":1,"kind":"verdict","title":"PASS · X","tag":"verdict-t-1","taskId":"t-1","cardId":"c-1","priority":3}""",
        )
        assertEquals("t-1", nuevo.taskId)
        assertEquals("c-1", nuevo.cardId)

        val viejo = json.decodeFromString(
            PushPayload.serializer(),
            """{"v":1,"kind":"verdict","title":"PASS · X","tag":"verdict-c-1","cardId":"c-1","priority":3}""",
        )
        assertNull(viejo.taskId)
        assertEquals("c-1", viejo.cardId)
    }

    @Test fun elFinDeTurnoLlevaTagPorSesion() {
        val p = ProtocolJson.decodeFromString(
            PushPayload.serializer(),
            """{"v":1,"kind":"turn","title":"Kai finished","body":"Open Potion to read it.","tag":"turn:s-1","sessionId":"s-1","priority":3}""",
        )
        assertEquals("turn:s-1", p.tag)
        assertEquals("s-1", p.sessionId)
        assertEquals("potion_agent", pushChannelId(p.kind))
    }
}
