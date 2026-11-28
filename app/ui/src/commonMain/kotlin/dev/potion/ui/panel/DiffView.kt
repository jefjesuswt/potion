package dev.potion.ui.panel

import androidx.compose.runtime.setValue
import androidx.compose.runtime.getValue
import androidx.compose.foundation.layout.PaddingValues
import dev.potion.ui.components.InsetCard
import dev.potion.ui.components.EmptyHint
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.HubError
import dev.potion.shared.client.HubUnavailable
import dev.potion.shared.data.WorkspaceRepository
import dev.potion.shared.protocol.ChangedFile
import dev.potion.shared.protocol.WorkspaceChanges
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import dev.potion.ui.theme.monoFamily

/**
 * Cambios de la carpeta de la sesión (git): rama y archivos con +/−; al tocar uno, su diff.
 * Se recarga al abrir la vista y cada vez que el agente termina un turno ([refreshKey]).
 */
@Composable
fun DiffView(sessionId: String, workspace: WorkspaceRepository, refreshKey: Int, modifier: Modifier = Modifier) {
    var changes by remember(sessionId) { mutableStateOf<WorkspaceChanges?>(null) }
    var error by remember(sessionId) { mutableStateOf<String?>(null) }
    var open by remember(sessionId) { mutableStateOf<String?>(null) }
    LaunchedEffect(sessionId, refreshKey) {
        error = null
        try {
            changes = workspace.changes(sessionId)
        } catch (e: HubError) {
            error = e.message
        } catch (e: HubUnavailable) {
            error = e.message
        }
    }
    val c = changes
    when {
        error != null -> PanelEmpty(error!!)
        c == null -> PanelEmpty("Loading changes…")
        !c.isGit -> PanelEmpty("This folder isn't a git repository, so there's nothing to compare.")
        else -> LazyColumn(modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            item {
                PanelSection(c.branch?.let { "Branch · $it" } ?: "Detached HEAD", "${c.files.size} file" + if (c.files.size == 1) "" else "s") {
                    if (c.files.isEmpty()) PanelEmpty("No uncommitted changes.")
                }
            }
            items(c.files, key = { it.path }) { f ->
                FileRow(f, sessionId, workspace, expanded = open == f.path, refreshKey = refreshKey) { open = if (open == f.path) null else f.path }
            }
        }
    }
}

@Composable
private fun FileRow(f: ChangedFile, sessionId: String, workspace: WorkspaceRepository, expanded: Boolean, refreshKey: Int, onToggle: () -> Unit) {
    val c = Potion.colors
    InsetCard(Modifier.animateContentSize(), shape = PotionShapes.sm, padding = PaddingValues(0.dp)) {
        Row(
            Modifier.fillMaxWidth().clickable(role = Role.Button, onClickLabel = if (expanded) "Hide diff" else "Show diff", onClick = onToggle).padding(horizontal = 12.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Column(Modifier.weight(1f)) {
                Text(f.path.substringAfterLast('/'), style = MaterialTheme.typography.bodyMedium.copy(fontFamily = monoFamily()), maxLines = 1, overflow = TextOverflow.Ellipsis)
                if ('/' in f.path) Text(f.path.substringBeforeLast('/'), style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            if (f.status == "??") Text("new", style = MaterialTheme.typography.labelSmall, color = c.info)
            if (f.added > 0) Text("+${f.added}", style = MaterialTheme.typography.labelMedium, color = c.ok, fontWeight = FontWeight.SemiBold)
            if (f.removed > 0) Text("−${f.removed}", style = MaterialTheme.typography.labelMedium, color = c.err, fontWeight = FontWeight.SemiBold)
        }
        if (expanded) FileDiffBody(sessionId, f.path, workspace, refreshKey)
    }
}

@Composable
private fun FileDiffBody(sessionId: String, path: String, workspace: WorkspaceRepository, refreshKey: Int) {
    val c = Potion.colors
    var diff by remember(path) { mutableStateOf<String?>(null) }
    LaunchedEffect(path, refreshKey) { diff = runCatching { workspace.diff(sessionId, path) }.getOrElse { it.message ?: "Couldn't load the diff." } }
    val text = diff ?: return EmptyHint("Loading…", Modifier.padding(12.dp))
    val lines = diffBody(text)
    if (lines.isEmpty()) return Text("No textual changes (binary or mode change).", style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(12.dp))
    Column(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(bottom = 8.dp)) {
        lines.forEach { (kind, line) ->
            Text(
                line.ifEmpty { " " },
                style = MaterialTheme.typography.bodySmall.copy(fontFamily = monoFamily()),
                softWrap = false,
                color = when (kind) {
                    DiffLineKind.Added -> c.ok
                    DiffLineKind.Removed -> c.err
                    DiffLineKind.Hunk -> c.info
                    else -> c.muted
                },
                modifier = Modifier
                    .background(
                        when (kind) {
                            DiffLineKind.Added -> c.okBg
                            DiffLineKind.Removed -> c.errBg
                            else -> androidx.compose.ui.graphics.Color.Transparent
                        },
                    )
                    .padding(horizontal = 12.dp, vertical = 1.dp),
            )
        }
    }
}
