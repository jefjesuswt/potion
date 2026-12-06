package dev.potion.shared

import dev.potion.shared.protocol.VerdictValue
import dev.potion.shared.transcript.VerdictText
import dev.potion.shared.transcript.parseVerdict
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class VerdictTextTest {
    @Test fun jsonFinalSueltoSeQuitaDelTexto() {
        val t = "El diff hace lo pedido salvo un caso.\n\n{\"verdict\":\"FAIL\",\"reason\":\"Botón activo.\",\"evidenceIds\":[]}  \n"
        assertEquals(VerdictText("El diff hace lo pedido salvo un caso.", VerdictValue.FAIL, "Botón activo."), parseVerdict(t))
    }

    @Test fun enBloqueJsonYSinTextoDelante() {
        assertEquals(VerdictText("", VerdictValue.PASS, "ok"), parseVerdict("```json\n{\"verdict\": \"PASS\", \"reason\": \"ok\"}\n```\n"))
        assertEquals(VerdictValue.BLOCKED, parseVerdict("Bloqueado.\n```\n{\"verdict\":\"BLOCKED\",\"reason\":\"x\"}\n```")?.verdict)
    }

    @Test fun objetosAnidadosNoConfunden() {
        val v = parseVerdict("Texto {a}\n{\"verdict\":\"PASS\",\"reason\":\"r\",\"meta\":{\"n\":1}}")
        assertEquals(VerdictText("Texto {a}", VerdictValue.PASS, "r"), v)
    }

    @Test fun loQueNoEsVeredictoSeDejaTalCual() {
        assertNull(parseVerdict("Hola"))
        assertNull(parseVerdict("{\"verdict\":\"MAYBE\",\"reason\":\"r\"}"))
        assertNull(parseVerdict("{\"verdict\":\"PASS\",\"reason\":\"r\"}\nY después más texto."))
        assertNull(parseVerdict("{\"other\":1,\"note\":\"\\\"verdict\\\"\"}"))
        assertNull(parseVerdict("roto {\"verdict\":\"PASS\""))
    }
}
