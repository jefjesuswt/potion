package dev.potion.ui.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.CLAUDE
import dev.potion.shared.protocol.ModelOption
import dev.potion.shared.protocol.OPENCODE
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.chat.effortLabel
import dev.potion.ui.chat.modeLabel
import dev.potion.ui.chat.modelLabel
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.SettingRow
import dev.potion.ui.components.SettingSwitch
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.roleLabel
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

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
            Text("This hub has no personas yet.", style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted)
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
        Mascot(look.shape, look.color, MascotState.Idle, 96.dp, primary = look.primary)
        Text(p.name, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
        Text(roleLabel(p.role), style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 4.dp)) {
            PrimaryPill("Edit ${p.name}", { onEditPersona(p) })
            SecondaryPill("New persona", onNewPersona)
        }
    }
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Field("Name", p.name)
        Field("Role", roleLabel(p.role))
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Field("Runtime", if (p.runtime == CLAUDE) "Claude" else if (p.runtime == OPENCODE) "OpenCode" else p.runtime, Modifier.weight(1f))
            Field("Model", modelLabel(p.model, models), Modifier.weight(1f))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Field("Effort", effortLabel(p.effort), Modifier.weight(1f))
            Field("Permission mode", modeLabel(p.permissionMode), Modifier.weight(1f))
        }
    }
    Column {
        SettingRow("Notifications", "Push when ${p.name} needs you") { SettingSwitch(true) }
    }
}

@Composable
private fun PersonaChip(p: PersonaSummary, selected: Boolean, onClick: () -> Unit) {
    val c = Potion.colors
    val look = PersonaLooks.of(p)
    Row(
        Modifier.clip(PotionShapes.pill)
            .background(if (selected) c.surface3 else c.surface)
            .border(1.dp, if (selected) c.fg.copy(alpha = 0.3f) else c.border, PotionShapes.pill)
            .clickable(role = Role.Tab, onClick = onClick)
            .padding(start = 4.dp, end = 12.dp, top = 4.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Mascot(look.shape, look.color, MascotState.Idle, 22.dp, primary = look.primary)
        Text(p.name, style = MaterialTheme.typography.labelLarge, color = if (selected) c.fg else c.muted)
    }
}

/** Un campo con su etiqueta encima, como en un formulario (aquí de solo lectura). */
@Composable
private fun Field(label: String, value: String, modifier: Modifier = Modifier) {
    val c = Potion.colors
    Column(modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, style = MaterialTheme.typography.labelLarge, color = c.fg)
        Text(
            value, style = MaterialTheme.typography.bodyMedium, color = c.fg,
            modifier = Modifier.fillMaxWidth().background(c.surface2, PotionShapes.sm).border(1.dp, c.border, PotionShapes.sm)
                .padding(horizontal = 12.dp, vertical = 10.dp),
        )
    }
}
