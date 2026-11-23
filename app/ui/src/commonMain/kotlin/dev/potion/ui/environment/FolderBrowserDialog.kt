package dev.potion.ui.environment

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Icon
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.HubError
import dev.potion.shared.client.HubUnavailable
import dev.potion.shared.data.EnvironmentRepository
import dev.potion.shared.protocol.FolderListing
import dev.potion.ui.components.PotionDialog
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/**
 * Explorador de carpetas del equipo del hub (como el diálogo de "guardar" de GTK): se navega
 * entrando en carpetas o por la ruta de arriba, y se elige la carpeta en la que estás.
 */
@Composable
fun FolderBrowserDialog(
    environments: EnvironmentRepository,
    title: String,
    confirmLabel: String,
    startPath: String?,
    onPick: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    var path by remember { mutableStateOf(startPath) }
    var showHidden by remember { mutableStateOf(false) }
    var listing by remember { mutableStateOf<FolderListing?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(path, showHidden) {
        error = null
        try {
            listing = environments.folders(path, showHidden)
        } catch (e: HubError) {
            error = e.message
        } catch (e: HubUnavailable) {
            error = e.message
        }
    }
    val current = listing
    PotionDialog(
        title = title,
        onDismiss = onDismiss,
        titleAction = {
            Row(
                Modifier.clickable(role = Role.Checkbox) { showHidden = !showHidden }.padding(end = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Checkbox(showHidden, null)
                Text("Ocultas", style = MaterialTheme.typography.bodyMedium, maxLines = 1)
            }
        },
        actions = {
            TextButton(onDismiss) { Text("Cancelar", color = Potion.colors.fg) }
            PrimaryPill(confirmLabel, { current?.let { onPick(it.path) } }, enabled = current != null)
        },
    ) { mod ->
        Column(mod, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (current != null) Breadcrumb(current.path, onGo = { path = it })
            error?.let { Text(it, color = Potion.colors.err, style = MaterialTheme.typography.bodyMedium) }
            Box(Modifier.weight(1f).fillMaxWidth().background(Potion.colors.surface2, PotionShapes.md)) {
                when {
                    current == null && error == null -> CircularProgressIndicator(Modifier.align(Alignment.Center))
                    current != null -> FolderList(current, onOpen = { path = it })
                }
            }
        }
    }
}

@Composable
private fun Breadcrumb(path: String, onGo: (String) -> Unit) {
    // La carpeta actual (el final de la ruta) siempre a la vista. Con reverseScrolling, la posición 0 es el
    // final: al entrar en otra carpeta se vuelve a 0 y la ruta queda anclada a la derecha sin esperar al layout.
    val scroll = rememberScrollState()
    LaunchedEffect(path) { scroll.scrollTo(0) }
    Row(Modifier.fillMaxWidth().horizontalScroll(scroll, reverseScrolling = true), verticalAlignment = Alignment.CenterVertically) {
        breadcrumb(path).forEachIndexed { i, (label, target) ->
            if (i > 1) Text("/", color = Potion.colors.muted)
            Text(
                label,
                style = MaterialTheme.typography.labelLarge,
                color = if (target == path) Potion.colors.fg else Potion.colors.muted,
                modifier = Modifier.testTag("crumb:$target").clickable(role = Role.Button) { onGo(target) }.padding(horizontal = 6.dp, vertical = 4.dp),
            )
        }
    }
}

@Composable
private fun FolderList(listing: FolderListing, onOpen: (String) -> Unit) {
    LazyColumn(Modifier.fillMaxWidth().testTag("folder-list")) {
        listing.parent?.let { parent ->
            item(key = "..") { FolderRow("..", "Subir un nivel", isGit = false) { onOpen(parent) } }
        }
        if (listing.entries.isEmpty()) {
            item { Text("No hay carpetas aquí.", style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(16.dp)) }
        }
        items(listing.entries, key = { it.path }) { e -> FolderRow(e.name, null, e.isGit) { onOpen(e.path) } }
    }
}

@Composable
private fun FolderRow(name: String, hint: String?, isGit: Boolean, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(role = Role.Button, onClickLabel = "Abrir $name", onClick = onClick).padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(PotionIcons.Folder, null, Modifier.size(18.dp), tint = Potion.colors.muted)
        Text(name, style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
        if (hint != null) Text(hint, style = MaterialTheme.typography.bodySmall)
        if (isGit) {
            Text(
                "git", style = MaterialTheme.typography.labelSmall,
                modifier = Modifier.background(Potion.colors.surface3, PotionShapes.pill).padding(horizontal = 8.dp, vertical = 2.dp),
            )
        }
    }
}
