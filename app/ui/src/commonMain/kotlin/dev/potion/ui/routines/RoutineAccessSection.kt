package dev.potion.ui.routines

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import dev.potion.ui.components.PotionSwitch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.RoutineMissedRuns
import dev.potion.shared.protocol.RoutineNotify
import dev.potion.ui.components.LabeledField
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.SegmentChip
import dev.potion.ui.components.SegmentStyle
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.monoFamily

/** Access: editar y la web, y la lista de comandos que puede ejecutar sin preguntar. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun AccessSection(f: RoutineFields, onChange: (RoutineFields) -> Unit) {
    val c = Potion.colors
    var command by remember { mutableStateOf("") }
    EditorSection("Access", "routine_access_editor") {
        Text(
            "A routine runs with nobody watching. It can always read; anything else it isn't allowed here is refused, and it says so in its summary.",
            style = MaterialTheme.typography.bodySmall, color = c.muted,
        )
        AccessSwitch("Edit files", "routine_access_edits", f.access.edits) { onChange(f.copy(access = f.access.copy(edits = it))) }
        AccessSwitch("Use the web", "routine_access_web", f.access.web) { onChange(f.copy(access = f.access.copy(web = it))) }
        Text("Commands it can run", style = MaterialTheme.typography.labelLarge)
        if (f.access.commands.isNotEmpty()) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                f.access.commands.forEachIndexed { i, cmd ->
                    Row(
                        Modifier.clip(RoundedCornerShape(6.dp)).background(c.surface3)
                            .clickable(role = Role.Button, onClickLabel = "Remove $cmd") { onChange(f.withoutCommand(i)) }
                            .padding(start = 8.dp, end = 6.dp, top = 4.dp, bottom = 4.dp)
                            .testTag("routine_command_remove_$i"),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text(cmd, style = MaterialTheme.typography.bodySmall, fontFamily = monoFamily())
                        Icon(PotionIcons.Close, "Remove", Modifier.size(12.dp), tint = c.muted)
                    }
                }
            }
        }
        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            LabeledField(null, command, placeholder = "git status", modifier = Modifier.weight(1f), fieldModifier = Modifier.testTag("routine_command")) {
                command = it
            }
            SecondaryPill("Add", { onChange(f.withCommand(command)); command = "" }, Modifier.padding(bottom = 4.dp).testTag("routine_command_add"))
        }
    }
}

@Composable
private fun AccessSwitch(label: String, tag: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        PotionSwitch(checked, onChange, Modifier.testTag(tag))
        Text(label, style = MaterialTheme.typography.bodyMedium)
    }
}

/** Missed runs y Result: qué hace si el hub estaba apagado y cuándo avisar. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun DeliverySection(f: RoutineFields, onChange: (RoutineFields) -> Unit) {
    EditorSection("Missed runs and result", "routine_delivery_editor") {
        Text("If the hub was off when it was due", style = MaterialTheme.typography.labelLarge)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf(RoutineMissedRuns.RunOnce to "Run once on wake", RoutineMissedRuns.Skip to "Skip").forEach { (m, label) ->
                SegmentChip(label, f.missedRuns == m, Modifier.testTag("routine_missed_${m.name}"), style = SegmentStyle.Outline) {
                    onChange(f.copy(missedRuns = m))
                }
            }
        }
        Text("Notify me when it finishes", style = MaterialTheme.typography.labelLarge)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf(RoutineNotify.OnFailure to "On failure", RoutineNotify.Always to "Always", RoutineNotify.Never to "Never").forEach { (n, label) ->
                SegmentChip(label, f.notify == n, Modifier.testTag("routine_notify_${n.name}"), style = SegmentStyle.Outline) {
                    onChange(f.copy(notify = n))
                }
            }
        }
    }
}
