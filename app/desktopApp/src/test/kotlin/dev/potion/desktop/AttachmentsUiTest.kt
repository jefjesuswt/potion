package dev.potion.desktop

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.runComposeUiTest
import dev.potion.shared.data.AttachmentRepository
import dev.potion.shared.data.AttachmentTarget
import dev.potion.shared.protocol.AttachmentInfo
import dev.potion.shared.protocol.AttachmentKind
import dev.potion.ui.chat.AttachmentReader
import dev.potion.ui.chat.AttachmentsState
import dev.potion.ui.chat.Composer
import dev.potion.ui.chat.ComposerAttachments
import dev.potion.ui.chat.MessageAttachments
import dev.potion.ui.chat.PickedFile
import dev.potion.ui.components.LocalActions
import dev.potion.ui.components.rememberActionRunner
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers

/** Adjuntos del compositor y del transcript (docs/decisions/0051 §4, estados 17-28). Sin hub: repositorio y lector falsos. */
@OptIn(ExperimentalTestApi::class)
class AttachmentsUiTest {
    private val scope = CoroutineScope(Dispatchers.Unconfined)

    private fun subido(id: String, name: String, size: Long = 1_200_000L) =
        AttachmentInfo(id, name, "image/png", size, AttachmentKind.Image)

    private val foto = PickedFile("u://1", "captura.png", "image/png", 1_200_000L)
    private val nota = PickedFile("u://2", "notas.md", "text/markdown", 4_000L)

    @Composable
    private fun frame(state: AttachmentsState?, nodeSession: Boolean = false, onSend: (String, List<String>) -> Unit = { _, _ -> }, files: List<PickedFile> = emptyList()) {
        PotionTheme(dark = true) {
            CompositionLocalProvider(LocalActions provides rememberActionRunner(remember { SnackbarHostState() })) {
                Column(Modifier.fillMaxWidth()) {
                    val s = remember { state }
                    Composer(
                        "Kai", busy = false, enabled = true, placeholder = "Message Kai…",
                        onSend = { text, _ -> onSend(text, s?.uploadedIds ?: emptyList()); s?.markSent() },
                        onInterrupt = {},
                        attachments = s?.let { ComposerAttachments(it, nodeSession = nodeSession, onPick = { it.add(files) }) },
                    )
                }
            }
        }
    }

    @Test fun sinCapacidadNoHayBotonConCapacidadSi() = runComposeUiTest {
        setContent { frame(null) }
        onNodeWithTag("composer_attach").assertDoesNotExist()

        setContent { frame(AttachmentsState(testAttachments(), fakeReader(), scope, AttachmentTarget.Session("s1"))) }
        onNodeWithTag("composer_attach").assertIsDisplayed()
    }

    @Test fun chipsConNombreTamanoYQuitar() = runComposeUiTest {
        val gate = CompletableDeferred<AttachmentInfo>()
        val st = AttachmentsState(testAttachments(gate), fakeReader(), scope, AttachmentTarget.Session("s1"))
        // Una subida colgada y una instantánea: el chip existe en ambos estados.
        setContent { frame(st, files = listOf(foto, nota)) }
        onNodeWithTag("composer_attach").performClick()
        waitForIdle()
        onNodeWithTag("composer_attachment_0").assertIsDisplayed()
        onNodeWithText("captura.png").assertIsDisplayed()
        onNodeWithText("1.2 MB").assertIsDisplayed()
        onNodeWithTag("composer_attachment_1").assertIsDisplayed()
        onNodeWithText("notas.md").assertIsDisplayed()
        onNodeWithTag("attach_uploading_0").assertIsDisplayed()
        onNodeWithTag("composer_attachment_0_remove").performClick()
        waitForIdle()
        onNodeWithText("captura.png").assertDoesNotExist()
        onNodeWithText("notas.md").assertIsDisplayed()
        gate.complete(subido("a9", "x.png"))
    }

    @Test fun subiendoMuestraProgresoYBloqueaElEnvio() = runComposeUiTest {
        val gate = CompletableDeferred<AttachmentInfo>()
        val st = AttachmentsState(testAttachments(gate), fakeReader(), scope, AttachmentTarget.Session("s1"))
        setContent { frame(st, files = listOf(foto)) }
        onNodeWithTag("composer_attach").performClick()
        waitForIdle()
        onNodeWithTag("attach_uploading_0").assertIsDisplayed()
        onNodeWithContentDescription("Send").assertIsNotEnabled()
        gate.complete(subido("a1", "captura.png"))
        waitForIdle()
        onNodeWithTag("attach_uploading_0").assertDoesNotExist()
    }

    @Test fun errorDeSubidaConReintento() = runComposeUiTest {
        var fail = true
        val repo = testAttachments { _, name, _, _ ->
            if (fail) throw dev.potion.shared.data.AttachmentUploadException("boom") else subido("a1", name)
        }
        val st = AttachmentsState(repo, fakeReader(), scope, AttachmentTarget.Session("s1"))
        setContent { frame(st, files = listOf(foto)) }
        onNodeWithTag("composer_attach").performClick()
        waitForIdle()
        onNodeWithTag("attach_error_0").assertIsDisplayed()
        onNodeWithContentDescription("Send").assertIsNotEnabled()
        fail = false
        onNodeWithText("Retry").performClick()
        waitForIdle()
        onNodeWithTag("attach_error_0").assertDoesNotExist()
        onNodeWithTag("composer_attachment_0").assertIsDisplayed()
    }

    @Test fun limiteDeCantidadAvisaSinSubirNada() = runComposeUiTest {
        var uploads = 0
        val st = AttachmentsState(
            testAttachments { _, name, _, bytes -> uploads++; subido("a", name, bytes.size.toLong()) },
            fakeReader(), scope, AttachmentTarget.Session("s1"),
        )
        val nueve = (0 until 9).map { PickedFile("u://$it", "n$it.txt", "text/plain", 100L) }
        setContent { frame(st, files = nueve) }
        onNodeWithTag("composer_attach").performClick()
        waitForIdle()
        onNodeWithTag("attach_limit").assertIsDisplayed()
        onNodeWithText("Max 8 files, 40 MB per message").assertIsDisplayed()
        assertEquals(0, uploads)
    }

    @Test fun tipoNoAdmitidoAvisaYSinSubir() = runComposeUiTest {
        var uploads = 0
        val st = AttachmentsState(
            testAttachments { _, name, _, bytes -> uploads++; subido("a", name, bytes.size.toLong()) },
            fakeReader(), scope, AttachmentTarget.Session("s1"),
        )
        setContent { frame(st, files = listOf(PickedFile("u://1", "imagen.svg", "image/svg+xml", 10_000L))) }
        onNodeWithTag("composer_attach").performClick()
        waitForIdle()
        onNodeWithTag("attach_unsupported").assertIsDisplayed()
        onNodeWithText("Unsupported file type").assertIsDisplayed()
        assertEquals(0, uploads)
    }

    @Test fun sesionDeNodoDesactivaElMas() = runComposeUiTest {
        val st = AttachmentsState(testAttachments(), fakeReader(), scope, AttachmentTarget.Session("s1"))
        setContent { frame(st, nodeSession = true) }
        onNodeWithTag("composer_attach").assertIsNotEnabled()
        onNodeWithTag("attach_node_unsupported").assertIsDisplayed()
        onNodeWithText("Attachments aren't available on remote nodes").assertIsDisplayed()
    }

    @Test fun envioActivoSoloConAdjuntos() = runComposeUiTest {
        var sent = "" to emptyList<String>()
        val st = AttachmentsState(testAttachments(), fakeReader(), scope, AttachmentTarget.Session("s1"))
        setContent { frame(st, files = listOf(nota), onSend = { text, ids -> sent = text to ids }) }
        onNodeWithContentDescription("Send").assertIsNotEnabled()
        onNodeWithTag("composer_attach").performClick()
        waitForIdle()
        // Sin texto: el envío sale con el archivo (estado 27) y el chip sale del compositor.
        onNodeWithContentDescription("Send").assertIsEnabled()
        onNodeWithContentDescription("Send").performClick()
        waitForIdle()
        assertEquals("" to listOf("a-notas.md"), sent)
        assertTrue(st.uploadedIds.isEmpty())
    }

    @Test fun transcriptMuestraChipsConNombre() = runComposeUiTest {
        setContent {
            PotionTheme(dark = true) {
                MessageAttachments(listOf(subido("a1", "captura.png"), AttachmentInfo("a2", "notas.md", "text/markdown", 4_000L, AttachmentKind.Text)))
            }
        }
        onNodeWithTag("message_attachment_0").assertIsDisplayed()
        onNodeWithText("captura.png").assertIsDisplayed()
        onNodeWithTag("message_attachment_1").assertIsDisplayed()
        onNodeWithText("notas.md").assertIsDisplayed()
    }

    @Test fun compositorApagadoApagaElMas() = runComposeUiTest {
        setContent {
            PotionTheme(dark = true) {
                CompositionLocalProvider(LocalActions provides rememberActionRunner(remember { SnackbarHostState() })) {
                    val st = remember { AttachmentsState(testAttachments(), fakeReader(), scope, AttachmentTarget.Session("s1")) }
                    Composer("Kai", busy = false, enabled = false, placeholder = "Can't reach the hub",
                        onSend = { _, _ -> }, onInterrupt = {},
                        attachments = ComposerAttachments(st, nodeSession = false, onPick = {}))
                }
            }
        }
        onNodeWithTag("composer_attach").assertIsNotEnabled()
    }

    @Test fun textoMasAdjuntoEnviaLosIds() = runComposeUiTest {
        var sent = "" to emptyList<String>()
        val st = AttachmentsState(testAttachments(), fakeReader(), scope, AttachmentTarget.Session("s1"))
        setContent { frame(st, files = listOf(foto), onSend = { text, ids -> sent = text to ids }) }
        onNodeWithTag("composer_attach").performClick()
        waitForIdle()
        onNode(hasSetTextAction()).performTextInput("mira esto")
        onNodeWithContentDescription("Send").performClick()
        waitForIdle()
        assertEquals("mira esto" to listOf("a-captura.png"), sent)
    }
}

private fun fakeReader(bytes: Map<String, ByteArray> = mapOf("u://1" to ByteArray(10), "u://2" to ByteArray(4))): AttachmentReader =
    object : AttachmentReader {
        override suspend fun read(uri: String): ByteArray = bytes[uri] ?: ByteArray(10)
        override fun thumbnail(uri: String): ImageBitmap? = null
    }

/** Repositorio falso: sube al instante con id `a-<nombre>`, o con la función dada. */
fun testAttachments(
    upload: suspend (target: AttachmentTarget, name: String, mime: String, bytes: ByteArray) -> AttachmentInfo =
        { _, name, _, bytes -> AttachmentInfo("a-$name", name, "image/png", bytes.size.toLong(), AttachmentKind.Image) },
): AttachmentRepository = AttachmentRepository(
    http = { _, _, fields, name, mime, bytes ->
        val target = fields["sessionId"]?.let { AttachmentTarget.Session(it) } ?: AttachmentTarget.Draft(fields["draftId"] ?: "d", fields["projectDir"])
        upload(target, name, mime, bytes)
    },
    hubUrl = { "http://hub-test/" },
    token = { "test" },
)

internal fun testAttachments(gate: CompletableDeferred<AttachmentInfo>): AttachmentRepository =
    testAttachments { _, name, _, _ -> gate.await().copy(id = "a-$name", name = name) }
