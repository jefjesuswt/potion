package dev.potion.ui.artifacts

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import dev.potion.shared.data.ArtifactRepository
import dev.potion.shared.data.BrowserRepository
import dev.potion.shared.protocol.ARTIFACT_VIEWER
import dev.potion.shared.protocol.Artifact
import dev.potion.ui.browser.LiveScreen
import dev.potion.ui.components.ScreenHeader
import dev.potion.ui.theme.Potion

/**
 * Un artefacto a pantalla completa, aparte del navegador de la sesión. Cuando el agente publica otra versión,
 * la cabecera y la página pasan a ella solas.
 */
@Composable
fun ArtifactViewer(start: Artifact, repo: ArtifactRepository, browser: (String) -> BrowserRepository, onBack: () -> Unit) {
    var artifact by remember(start) { mutableStateOf(start) }
    var url by remember(start) { mutableStateOf<String?>(null) }
    var error by remember(start) { mutableStateOf<String?>(null) }
    LaunchedEffect(start) {
        runCatching { repo.url(artifact) }.onSuccess { url = it }.onFailure { error = it.message }
        repo.changes.collect { a ->
            if (a.projectDir == artifact.projectDir && a.name == artifact.name) {
                artifact = a
                runCatching { repo.url(a) }.onSuccess { url = it }
            }
        }
    }
    val c = Potion.colors
    Column(Modifier.fillMaxSize().background(c.bg).testTag("artifact_viewer")) {
        ScreenHeader("${artifact.title} · v${artifact.latest}", onBack)
        Box(Modifier.fillMaxWidth().weight(1f).background(c.surface2), contentAlignment = Alignment.Center) {
            val u = url
            if (u == null) {
                Text(error ?: "Opening…", style = MaterialTheme.typography.bodyMedium, color = c.muted)
            } else {
                ArtifactWebView(u, Modifier.fillMaxSize().testTag("artifact_screen")) { HubViewer(artifact, repo, browser) }
            }
        }
    }
}

/** Sin vista web: el visor del hub en vivo, con sus fotogramas. */
@Composable
private fun HubViewer(a: Artifact, repo: ArtifactRepository, browser: (String) -> BrowserRepository) {
    val viewer = remember { browser(ARTIFACT_VIEWER) }
    LaunchedEffect(a.projectDir, a.name) { runCatching { repo.view(a) } }
    LiveScreen(viewer, Modifier.fillMaxSize(), tag = "artifact_screen")
}
