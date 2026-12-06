package dev.potion.shared

import dev.potion.shared.data.ATTACHMENT_FORM_FIELD
import dev.potion.shared.data.AttachmentRepository
import dev.potion.shared.data.AttachmentTarget
import dev.potion.shared.data.AttachmentUploadException
import dev.potion.shared.protocol.AttachmentInfo
import dev.potion.shared.protocol.AttachmentKind
import dev.potion.shared.protocol.AttachmentRejection
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.shared.protocol.Requests
import dev.potion.shared.protocol.SessionEvent
import dev.potion.shared.protocol.SessionEventEnvelope
import dev.potion.shared.protocol.attachmentKindOf
import dev.potion.shared.protocol.formatAttachmentSize
import dev.potion.shared.protocol.validateAttachments
import dev.potion.shared.transcript.Transcript
import dev.potion.shared.transcript.TranscriptItem
import dev.potion.shared.transcript.TranscriptReducer
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.encodeToString
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Contrato de adjuntos 0051 §4, lado app: tipos, límites, payloads, subida y replay. */
class AttachmentsTest {
    // Tipos (feature map: png/jpeg/webp/gif, pdf, texto; fuera: svg, zip, binarios)
    @Test fun clasificaImagenPdfYTexto() {
        assertEquals(AttachmentKind.Image, attachmentKindOf("image/png", "captura.png"))
        assertEquals(AttachmentKind.Image, attachmentKindOf("image/jpeg", "foto.jpg"))
        assertEquals(AttachmentKind.Image, attachmentKindOf("image/webp", "a.webp"))
        assertEquals(AttachmentKind.Image, attachmentKindOf("image/gif", "a.gif"))
        assertEquals(AttachmentKind.Pdf, attachmentKindOf("application/pdf", "informe.pdf"))
        assertEquals(AttachmentKind.Text, attachmentKindOf("text/markdown", "notas.md"))
        assertEquals(AttachmentKind.Text, attachmentKindOf("text/plain", "datos.txt"))
        assertEquals(AttachmentKind.Text, attachmentKindOf("application/octet-stream", "Main.kt"))
    }

    @Test fun rechazaSvgZipYBinarios() {
        assertNull(attachmentKindOf("image/svg+xml", "imagen.svg"))
        assertNull(attachmentKindOf("application/zip", "paquete.zip"))
        assertNull(attachmentKindOf("application/octet-stream", "app.apk"))
        assertNull(attachmentKindOf("", "sin-extension"))
    }

    // Límites (estados 22-23)
    @Test fun loteValidoPasa() {
        val ok = validateAttachments(
            0, 0,
            listOf(
                Triple("captura.png", "image/png", 1_200_000L),
                Triple("informe.pdf", "application/pdf", 3_000_000L),
                Triple("notas.md", "text/markdown", 4_000L),
            ),
        )
        assertNull(ok)
    }

    @Test fun nueveArchivosExcedenElMaximo() {
        val files = List(9) { Triple("n$it.txt", "text/plain", 100L) }
        assertIs<AttachmentRejection.MessageLimit>(validateAttachments(0, 0, files))
    }

    @Test fun masDe40MBEnTotalSeRechaza() {
        val files = listOf(Triple("a.pdf", "application/pdf", 20_000_000L), Triple("b.pdf", "application/pdf", 20_000_001L))
        val r = validateAttachments(0, 0, files)
        assertIs<AttachmentRejection.MessageLimit>(r)
        assertContains(r.message, "40 MB")
    }

    @Test fun imagenDe11MBExcedeSuTope() {
        val r = validateAttachments(0, 0, listOf(Triple("grande.png", "image/png", 11_000_000L)))
        assertIs<AttachmentRejection.TooLarge>(r)
        assertContains(r.message, "10 MB")
    }

    @Test fun tipoNoAdmitidoNoSeSube() {
        val r = validateAttachments(0, 0, listOf(Triple("imagen.svg", "image/svg+xml", 10_000L)))
        assertIs<AttachmentRejection.UnsupportedType>(r)
    }

    @Test fun tamanoSeFormatea() {
        assertEquals("1.2 MB", formatAttachmentSize(1_200_000L))
        assertEquals("3 MB", formatAttachmentSize(3_000_000L))
        assertEquals("4 KB", formatAttachmentSize(4_000L))
        assertEquals("900 B", formatAttachmentSize(900L))
    }

    // Payloads (estados 21, 29, 31)
    @Test fun sendLlevaLosIds() {
        val json = ProtocolJson.encodeToString(Requests.SessionSend.payload, dev.potion.shared.protocol.SessionSendPayload("s1", "mira esto", dev.potion.shared.protocol.SendMode.Steer, listOf("a1")))
        assertContains(json, "\"attachments\":[\"a1\"]")
    }

    @Test fun startLlevaIdsYDraft() {
        val json = ProtocolJson.encodeToString(
            Requests.SessionStart.payload,
            dev.potion.shared.protocol.SessionStartPayload("kai", "/tmp/p", "mira", attachments = listOf("a1"), draftId = "d1"),
        )
        assertContains(json, "\"attachments\":[\"a1\"]")
        assertContains(json, "\"draftId\":\"d1\"")
    }

    @Test fun interruptNoDeclaraAdjuntos() {
        val json = ProtocolJson.encodeToString(Requests.SessionInterrupt.payload, dev.potion.shared.protocol.SessionInterruptPayload("s1", "para"))
        assertFalse(json.contains("attachments"), "session.interrupt no lleva adjuntos (estado 31): $json")
    }

    // Welcome: hub viejo sin capabilities (estado 25) y hub nuevo con ellas
    @Test fun welcomeSinCapabilitiesEsHubViejo() {
        val w = ProtocolJson.decodeFromString(HubMessage.Welcome.serializer(), """{"hubVersion":"0.37.0","lastSeq":1}""")
        assertTrue(w.capabilities.isEmpty())
        assertNull(w.protocolVersion)
    }

    @Test fun welcomeNuevoTraeAttachments() {
        val w = ProtocolJson.decodeFromString(HubMessage.Welcome.serializer(), """{"hubVersion":"0.38.0","lastSeq":1,"protocolVersion":"0.38.0","capabilities":["voice","attachments"]}""")
        assertContains(w.capabilities, "attachments")
    }

    // Replay: el mensaje conserva sus adjuntos (estado 26)
    @Test fun elReductorConservaLosAdjuntosDelMensaje() {
        val info = AttachmentInfo("a1", "captura.png", "image/png", 1_200_000L, AttachmentKind.Image)
        val t = TranscriptReducer.reduce(
            Transcript.Empty,
            SessionEventEnvelope(101, "s1", 1, SessionEvent.UserMessage("mira esto", SessionEvent.UserMessage.Mode.Steer, attachments = listOf(info))),
        )
        val user = t.items.single() as TranscriptItem.User
        assertEquals(listOf(info), user.attachments)
    }

    @Test fun elFixtureViejoSigueDecodificandoSinAdjuntos() {
        val env = ProtocolJson.decodeFromString(
            SessionEventEnvelope.serializer(),
            """{"seq":101,"sessionId":"s-kai-1","ts":1,"event":{"kind":"user_message","text":"hola","mode":"steer"}}""",
        )
        val user = (env.event as SessionEvent.UserMessage)
        assertTrue(user.attachments.isEmpty())
    }

    // Subida: sessionId xor draftId+projectDir, nombre saneado, errores
    @Test fun subeConSessionId() = runTest {
        var gotFields: Map<String, String>? = null
        var gotName = ""
        val repo = AttachmentRepository(
            http = { _, _, fields, name, _, _ ->
                gotFields = fields; gotName = name
                AttachmentInfo("a1", name, "image/png", 3, AttachmentKind.Image)
            },
            hubUrl = { "ws://127.0.0.1:7317/ws" },
            token = { "t" },
        )
        val info = repo.upload(AttachmentTarget.Session("s1"), "captura.png", "image/png", byteArrayOf(1, 2, 3))
        assertEquals(mapOf("sessionId" to "s1"), gotFields)
        assertEquals("a1", info.id)
    }

    @Test fun subeConDraftIdYProjectDir() = runTest {
        var gotFields: Map<String, String>? = null
        val repo = AttachmentRepository(
            http = { _, _, fields, name, _, _ ->
                gotFields = fields
                AttachmentInfo("a1", name, "text/plain", 3, AttachmentKind.Text)
            },
            hubUrl = { "ws://127.0.0.1:7317/ws" },
            token = { "t" },
        )
        repo.upload(AttachmentTarget.Draft("d1", "/tmp/p"), "../notas.md", "text/plain", byteArrayOf(1))
        assertEquals(mapOf("draftId" to "d1", "projectDir" to "/tmp/p"), gotFields)
    }

    @Test fun sinHubEmparejadoFalla() = runTest {
        val repo = AttachmentRepository({ _, _, _, _, _, _ -> error("no debe subir") }, hubUrl = { null }, token = { null })
        var failed = false
        try {
            repo.upload(AttachmentTarget.Session("s1"), "a.txt", "text/plain", byteArrayOf(1))
        } catch (e: AttachmentUploadException) {
            failed = true
        }
        assertTrue(failed)
    }

    @Test fun elCampoDelArchivoEsFile() {
        assertEquals("file", ATTACHMENT_FORM_FIELD)
    }
}
