package dev.potion.ui.artifacts

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.data.ArtifactRepository
import dev.potion.shared.protocol.Artifact
import dev.potion.ui.board.ago
import dev.potion.ui.components.ScreenHeader
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.jetbrains.compose.resources.decodeToImageBitmap
import kotlin.io.encoding.Base64
import kotlin.io.encoding.ExperimentalEncodingApi
import kotlin.time.Clock

/** Carpeta del proyecto como la muestra el sidebar. */
fun projectName(dir: String): String = dir.trimEnd('/').substringAfterLast('/')

/** Una vista previa y la versión que muestra. */
class Preview(val version: Int, val image: ImageBitmap)

/**
 * Artifacts (menú): galería de las páginas que publicaron los agentes, de todos los proyectos con sesiones
 * (docs/features/browser.md). Un toque abre el visor; una versión nueva actualiza la tarjeta y su vista previa.
 */
@OptIn(ExperimentalEncodingApi::class)
@Composable
fun ArtifactsScreen(repo: ArtifactRepository, projectDirs: List<String>, onOpen: (Artifact) -> Unit, onBack: (() -> Unit)?) {
    var items by remember { mutableStateOf<List<Artifact>?>(null) }
    val previews = remember { mutableStateMapOf<Pair<String, String>, Preview>() }
    suspend fun preview(a: Artifact) {
        if (previews[a.projectDir to a.name]?.version == a.latest) return
        val t = runCatching { repo.thumbnail(a) }.getOrNull() ?: return
        val image = withContext(Dispatchers.Default) { runCatching { Base64.decode(t.data).decodeToImageBitmap() }.getOrNull() } ?: return
        previews[a.projectDir to a.name] = Preview(t.version, image)
    }
    LaunchedEffect(projectDirs) {
        val list = repo.list(projectDirs)
        items = list
        list.forEach { preview(it) }
    }
    LaunchedEffect(repo) {
        repo.changes.collect { a ->
            items = listOf(a) + items.orEmpty().filterNot { it.projectDir == a.projectDir && it.name == a.name }
            preview(a)
        }
    }

    val c = Potion.colors
    Column(Modifier.fillMaxSize().background(c.bg)) {
        ScreenHeader("Artifacts", onBack)
        Text("Web pages your agents published", Modifier.padding(horizontal = 24.dp), style = MaterialTheme.typography.bodyMedium, color = c.muted)
        val list = items
        when {
            list == null -> Empty("Loading artifacts…", null)
            list.isEmpty() -> Empty("No artifacts yet", "Agents publish web pages with artifact_publish. They show up here.")
            else -> LazyVerticalGrid(
                GridCells.Adaptive(260.dp), Modifier.fillMaxSize().testTag("artifacts_grid"),
                contentPadding = PaddingValues(16.dp), horizontalArrangement = Arrangement.spacedBy(14.dp), verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                items(list, key = { "${it.projectDir}/${it.name}" }) { a -> ArtifactCard(a, previews[a.projectDir to a.name]) { onOpen(a) } }
            }
        }
    }
}

@Composable
private fun ArtifactCard(a: Artifact, preview: Preview?, onClick: () -> Unit) {
    val c = Potion.colors
    val now = Clock.System.now().toEpochMilliseconds()
    Column(
        Modifier.fillMaxWidth().clip(PotionShapes.md).background(c.surface2).border(1.dp, c.border, PotionShapes.md)
            .clickable(onClick = onClick).testTag("artifact_card:${projectName(a.projectDir)}/${a.name}"),
    ) {
        Box(Modifier.fillMaxWidth().height(160.dp).background(c.surface3), contentAlignment = Alignment.Center) {
            if (preview != null) Image(preview.image, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
            else Text("No preview yet", style = MaterialTheme.typography.labelSmall, color = c.muted)
        }
        Column(Modifier.padding(horizontal = 14.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(a.title, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            val time = a.versions.lastOrNull()?.let { ago(it.createdAt, now) }.orEmpty()
            Text("v${a.latest} · ${projectName(a.projectDir)} · $time", style = MaterialTheme.typography.labelSmall, color = c.muted)
        }
    }
}

@Composable
private fun Empty(title: String, body: String?) {
    Column(Modifier.fillMaxSize().padding(32.dp).testTag("artifacts_empty"), verticalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterVertically), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(title, style = MaterialTheme.typography.titleSmall)
        body?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted) }
    }
}
