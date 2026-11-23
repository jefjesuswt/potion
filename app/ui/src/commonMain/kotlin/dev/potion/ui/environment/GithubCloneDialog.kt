package dev.potion.ui.environment

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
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
 * Clonar un repo de tu cuenta de GitHub (vía `gh` en el equipo del hub). Eliges el repo y la carpeta
 * donde clonarlo (por defecto, tu home; se cambia con el explorador). Si ya estaba clonado, se reutiliza.
 */
@Composable
fun GithubCloneDialog(environments: EnvironmentRepository, onCloned: (String) -> Unit, onDismiss: () -> Unit) {
    val scope = rememberCoroutineScope()
    var repos by remember { mutableStateOf<List<GithubRepo>?>(null) }
    var parent by remember { mutableStateOf<String?>(null) }
    var query by remember { mutableStateOf("") }
    var selected by remember { mutableStateOf<GithubRepo?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var cloning by remember { mutableStateOf(false) }
    var choosingParent by remember { mutableStateOf(false) }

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
    LaunchedEffect(Unit) {
        guard { parent = environments.folders().home }
        guard { repos = environments.githubRepos() }
    }

    if (choosingParent) {
        FolderBrowserDialog(environments, "¿Dónde lo clono?", "Clonar aquí", parent, onPick = { parent = it; choosingParent = false }, onDismiss = { choosingParent = false })
    }

    PotionDialog(
        title = "Clonar de GitHub",
        onDismiss = onDismiss,
        actions = {
            TextButton(onDismiss) { Text("Cancelar", color = Potion.colors.fg) }
            PrimaryPill(if (cloning) "Clonando…" else "Clonar y usar", {
                val repo = selected ?: return@PrimaryPill
                val into = parent ?: return@PrimaryPill
                cloning = true
                scope.launch { guard { onCloned(environments.clone(repo.nameWithOwner, into)) }; cloning = false }
            }, enabled = selected != null && parent != null && !cloning)
        },
    ) { mod ->
        Column(mod, verticalArrangement = Arrangement.spacedBy(10.dp)) {
            OutlinedTextField(query, { query = it }, placeholder = { Text("Buscar repo") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            error?.let { Text(it, color = Potion.colors.err, style = MaterialTheme.typography.bodyMedium) }
            Box(Modifier.weight(1f).fillMaxWidth().background(Potion.colors.surface2, PotionShapes.md)) {
                val list = repos
                if (list == null && error == null) CircularProgressIndicator(Modifier.align(Alignment.Center))
                if (list != null) {
                    LazyColumn {
                        items(list.filter { query.isBlank() || it.nameWithOwner.contains(query.trim(), ignoreCase = true) }, key = { it.nameWithOwner }) { r ->
                            RepoRow(r, selected = r == selected) { selected = r }
                        }
                    }
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    "Se clonará en ${parent ?: "…"}/${selected?.name ?: "<repo>"}",
                    style = MaterialTheme.typography.bodySmall, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f),
                )
                TextButton({ choosingParent = true }) { Text("Cambiar carpeta", color = Potion.colors.fg) }
            }
        }
    }
}

@Composable
private fun RepoRow(r: GithubRepo, selected: Boolean, onClick: () -> Unit) {
    val c = Potion.colors
    Column(
        Modifier.fillMaxWidth()
            .background(if (selected) c.surface3 else androidx.compose.ui.graphics.Color.Transparent)
            .clickable(role = Role.RadioButton, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 10.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(r.nameWithOwner, style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
            if (r.isPrivate) Text("privado", style = MaterialTheme.typography.labelSmall)
        }
        if (r.description.isNotBlank()) Text(r.description, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}
