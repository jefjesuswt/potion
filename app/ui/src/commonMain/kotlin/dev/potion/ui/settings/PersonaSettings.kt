package dev.potion.ui.settings

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.CLAUDE
import dev.potion.shared.protocol.ModelOption
import dev.potion.shared.protocol.OPENCODE
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.components.effortLabel
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.components.modeLabel
import dev.potion.ui.components.modelLabel
import dev.potion.ui.components.runtimeLabel
import dev.potion.ui.components.EmptyHint
import dev.potion.ui.components.LabeledField
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.SegmentChip
import dev.potion.ui.components.SegmentStyle
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.SettingRow
import dev.potion.ui.components.SettingSwitch
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.roleLabel
import dev.potion.ui.theme.Potion

/**
 * Personas, como la ficha de un bot en Grok: arriba eliges a quién; debajo, su mascota grande, sus
 * campos (nombre, rol, modelo, esfuerzo, modo) y los botones para editarla o crear una nueva.
 */
@Composable
internal fun PersonaSettings(
    personas: List<PersonaSummary>,
    models: List<ModelOption>,
    onEditPersona: (PersonaSummary) -> Unit,
    onNewPersona: () -> Unit,
) {
    if (personas.isEmpty()) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            EmptyHint("This hub has no personas yet.")
            PrimaryPill("New persona", onNewPersona)
        }
        return
    }
    var selectedId by rememberSaveable { mutableStateOf(personas.first().id) }
    val p = personas.firstOrNull { it.id == selectedId } ?: personas.first()
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        personas.forEach { PersonaChip(it, it.id == p.id) { selectedId = it.id } }
    }
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        val look = PersonaLooks.of(p)
        PersonaMascot(look, MascotState.Idle, 96.dp, primary = look.primary)
        Text(p.name, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
        Text(roleLabel(p.role), style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 4.dp)) {
            PrimaryPill("Edit ${p.name}", { onEditPersona(p) })
            SecondaryPill("New persona", onNewPersona)
        }
    }
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        LabeledField("Name", p.name, readOnly = true)
        LabeledField("Role", roleLabel(p.role), readOnly = true)
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            LabeledField("Runtime", runtimeLabel(p.runtime), readOnly = true, modifier = Modifier.weight(1f))
            LabeledField("Model", modelLabel(p.model, models), readOnly = true, modifier = Modifier.weight(1f))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            LabeledField("Effort", effortLabel(p.effort), readOnly = true, modifier = Modifier.weight(1f))
            LabeledField("Permission mode", modeLabel(p.permissionMode), readOnly = true, modifier = Modifier.weight(1f))
        }
    }
    Column {
        SettingRow("Notifications", "Push when ${p.name} needs you") { SettingSwitch(true) }
    }
}

@Composable
private fun PersonaChip(p: PersonaSummary, selected: Boolean, onClick: () -> Unit) {
    val look = PersonaLooks.of(p)
    SegmentChip(p.name, selected, style = SegmentStyle.Outline, leading = { PersonaMascot(look, MascotState.Idle, 22.dp, primary = look.primary) }, onClick = onClick)
}
