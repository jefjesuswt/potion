package dev.potion.ui.evidence

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.unit.dp
import dev.potion.shared.data.EvidenceRepository
import dev.potion.shared.protocol.Evidence
import dev.potion.ui.board.EvidenceView
import dev.potion.ui.board.evidenceIcon
import dev.potion.ui.board.evidenceView
import dev.potion.ui.board.parseTsv
import dev.potion.ui.components.LocalActions
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import dev.potion.ui.theme.monoFamily
import kotlinx.coroutines.CancellationException
import org.jetbrains.compose.resources.ExperimentalResourceApi
import org.jetbrains.compose.resources.decodeToImageBitmap

private sealed interface Loaded {
    data object Loading : Loaded
    data class Picture(val bitmap: ImageBitmap) : Loaded
    data class Plain(val text: String) : Loaded
    data class Rows(val rows: List<List<String>>) : Loaded
    data class Failed(val message: String) : Loaded
}

private const val MAX_TEXT_CHARS = 200_000

/**
 * El archivo de una evidencia: imágenes, tablas (`.tsv`) y texto se ven aquí; el video (y lo que la app no sabe
 * pintar) se abre con el visor del sistema, con el enlace firmado del hub.
 */
@Composable
fun EvidenceContent(cardId: String, ev: Evidence, repo: EvidenceRepository, modifier: Modifier = Modifier) {
    val view = evidenceView(ev.fileName)
    Box(modifier.background(Potion.colors.surface, PotionShapes.lg).padding(16.dp), contentAlignment = Alignment.Center) {
        when (view) {
            EvidenceView.Image, EvidenceView.Table, EvidenceView.Text -> Inline(cardId, ev, view, repo)
            EvidenceView.Video, EvidenceView.External -> OpenOutside(cardId, ev, view, repo)
        }
    }
}

@OptIn(ExperimentalResourceApi::class)
@Composable
private fun Inline(cardId: String, ev: Evidence, view: EvidenceView, repo: EvidenceRepository) {
    val loaded by produceState<Loaded>(Loaded.Loading, cardId, ev.id) {
        value = try {
            val bytes = repo.bytes(cardId, ev.id)
            when (view) {
                EvidenceView.Image -> Loaded.Picture(bytes.decodeToImageBitmap())
                EvidenceView.Table -> Loaded.Rows(parseTsv(bytes.decodeToString().take(MAX_TEXT_CHARS)))
                else -> Loaded.Plain(bytes.decodeToString().take(MAX_TEXT_CHARS))
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Loaded.Failed(e.message ?: "Couldn't load ${ev.fileName}.")
        }
    }
    when (val l = loaded) {
        Loaded.Loading -> CircularProgressIndicator()
        is Loaded.Picture -> Image(l.bitmap, ev.fileName, Modifier.fillMaxSize(), contentScale = ContentScale.Fit)
        is Loaded.Plain -> SelectionContainer(Modifier.fillMaxSize()) {
            Text(
                l.text, style = MaterialTheme.typography.bodySmall.copy(fontFamily = monoFamily()),
                modifier = Modifier.verticalScroll(rememberScrollState()).horizontalScroll(rememberScrollState()),
            )
        }
        is Loaded.Rows -> TsvTable(l.rows, Modifier.fillMaxSize())
        is Loaded.Failed -> Text(l.message, color = Potion.colors.err, style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
private fun OpenOutside(cardId: String, ev: Evidence, view: EvidenceView, repo: EvidenceRepository) {
    val uris = LocalUriHandler.current
    val actions = LocalActions.current
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Icon(evidenceIcon(ev), null, Modifier.size(48.dp), tint = Potion.colors.muted)
        Text(ev.fileName, style = MaterialTheme.typography.bodyMedium.copy(fontFamily = monoFamily()))
        PrimaryPill(if (view == EvidenceView.Video) "Play video" else "Open file", {
            actions.run {
                val url = repo.url(cardId, ev.id)
                runCatching { uris.openUri(url) }.onFailure { actions.notify("No app here can open ${ev.fileName}.") }
            }
        })
        Text("Opens in your system's player. The link is valid for 15 minutes.", style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted)
    }
}
