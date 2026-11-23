package dev.potion.ui.board

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.potion.ui.components.PotionDialog
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.SegmentChip

/** Lo necesario para crear una tarjeta. La tarjeta nace en Backlog. */
data class NewCard(val projectDir: String, val title: String, val body: String, val feature: String)

@Composable
fun NewCardDialog(projects: List<String>, initialProject: String?, onCreate: (NewCard) -> Unit, onDismiss: () -> Unit) {
    var project by remember { mutableStateOf(initialProject ?: projects.firstOrNull().orEmpty()) }
    var title by remember { mutableStateOf("") }
    var body by remember { mutableStateOf("") }
    var feature by remember { mutableStateOf("") }
    PotionDialog(
        "New card", onDismiss,
        actions = {
            TextButton(onDismiss) { Text("Cancel") }
            PrimaryPill("Create", { onCreate(NewCard(project.trim(), title.trim(), body.trim(), feature.trim())) }, enabled = project.isNotBlank() && title.isNotBlank())
        },
    ) { mod ->
        Column(mod.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            OutlinedTextField(title, { title = it }, label = { Text("Title") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(body, { body = it }, label = { Text("What has to be done") }, minLines = 3, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(feature, { feature = it }, label = { Text("Feature (optional, docs/features/<name>.md)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(project, { project = it }, label = { Text("Project folder (on the hub)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            if (projects.isNotEmpty()) {
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    projects.forEach { p -> SegmentChip(projectName(p), selected = p == project) { project = p } }
                }
            }
        }
    }
}

/** Bloquear exige motivo (SPEC §11): se pide antes de mandar el movimiento. */
@Composable
fun BlockReasonDialog(cardTitle: String, onBlock: (String) -> Unit, onDismiss: () -> Unit) {
    var reason by remember { mutableStateOf("") }
    PotionDialog(
        "Block «$cardTitle»", onDismiss,
        actions = {
            TextButton(onDismiss) { Text("Cancel") }
            PrimaryPill("Block", { onBlock(reason.trim()) }, enabled = reason.isNotBlank())
        },
    ) { mod ->
        OutlinedTextField(reason, { reason = it }, label = { Text("Why is it blocked?") }, minLines = 3, modifier = mod)
    }
}
