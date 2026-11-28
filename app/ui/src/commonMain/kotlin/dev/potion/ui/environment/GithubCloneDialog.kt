package dev.potion.ui.environment

import androidx.compose.runtime.setValue
import androidx.compose.runtime.getValue
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.foundation.layout.fillMaxSize
import dev.potion.ui.components.RowDensity
import dev.potion.ui.components.LoadingBox
import dev.potion.ui.components.ListRow
import dev.potion.ui.components.LabeledField
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.HubError
import dev.potion.shared.client.HubUnavailable
import dev.potion.shared.data.EnvironmentRepository
import dev.potion.shared.protocol.GithubRepo
import dev.potion.ui.components.PotionDialog
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import kotlinx.coroutines.launch

/**
 * Clonar un repo de tu cuenta de GitHub (vía `gh` en el equipo del hub), en dos pasos:
 * eliges el repo y, al pulsar "Elegir carpeta…", el explorador te pregunta dónde clonarlo.
 * Si ya estaba clonado en esa carpeta, se reutiliza.
 */
@Composable
fun GithubCloneDialog(environments: EnvironmentRepository, onCloned: (String) -> Unit, onDismiss: () -> Unit) {
    val scope = rememberCoroutineScope()
    var repos by remember { mutableStateOf<List<GithubRepo>?>(null) }
    var query by remember { mutableStateOf("") }
    var selected by remember { mutableStateOf<GithubRepo?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var askingFolder by remember { mutableStateOf(false) }
    var cloningInto by remember { mutableStateOf<String?>(null) }

    suspend fun guard(block: suspend () -> Unit) {
        error = null
        try {
            block()
        } catch (e: HubError) {
            error = e.message
        } catch (e: HubUnavailable) {
            error = e.message
        }
    }
    LaunchedEffect(Unit) { guard { repos = environments.githubRepos() } }

    val repo = selected
    if (askingFolder && repo != null) {
        FolderBrowserDialog(
            environments, "Where should ${repo.name} go?", "Clone here", startPath = null,
            onPick = { parent ->
                askingFolder = false
                cloningInto = parent
                scope.launch {
                    guard { onCloned(environments.clone(repo.nameWithOwner, parent)) }
                    cloningInto = null
                }
            },
            onDismiss = { askingFolder = false },
        )
    }

    PotionDialog(
        title = "Clone from GitHub",
        onDismiss = onDismiss,
        actions = {
            TextButton(onDismiss) { Text("Cancel", color = Potion.colors.fg) }
            PrimaryPill(
                if (cloningInto != null) "Cloning…" else "Choose folder…",
                { askingFolder = true },
                enabled = repo != null && cloningInto == null,
            )
        },
    ) { mod ->
        Column(mod, verticalArrangement = Arrangement.spacedBy(10.dp)) {
            LabeledField(null, query, placeholder = "Search repos") { query = it }
            error?.let { Text(it, color = Potion.colors.err, style = MaterialTheme.typography.bodyMedium) }
            cloningInto?.let { Text("Cloning ${repo?.nameWithOwner} into $it…", style = MaterialTheme.typography.bodySmall) }
            Box(Modifier.weight(1f).fillMaxWidth().background(Potion.colors.surface2, PotionShapes.md)) {
                val list = repos
                if (list == null && error == null) LoadingBox(Modifier.fillMaxSize())
                if (list != null) {
                    LazyColumn {
                        items(list.filter { query.isBlank() || it.nameWithOwner.contains(query.trim(), ignoreCase = true) }, key = { it.nameWithOwner }) { r ->
                            RepoRow(r, selected = r == selected) { selected = r }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun RepoRow(r: GithubRepo, selected: Boolean, onClick: () -> Unit) {
    ListRow(onClick, selected = selected, density = RowDensity.Normal, shape = RectangleShape, role = Role.RadioButton) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(r.nameWithOwner, style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
            if (r.isPrivate) Text("private", style = MaterialTheme.typography.labelSmall)
        }
        if (r.description.isNotBlank()) Text(r.description, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}
