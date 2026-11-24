package dev.potion.ui.debate

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.DEBATE_MAX_TURNS
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.components.BottomAction
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.components.LabeledField
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.SectionLabel
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.theme.Potion

/** Formulario para abrir un debate: sirve tanto en el panel derecho de escritorio como en la hoja móvil. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun NewDebateContent(
    personas: List<PersonaSummary>,
    onStart: (topic: String, personaIds: List<String>, maxTurns: Int) -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var topic by remember { mutableStateOf("") }
    var picked by remember { mutableStateOf(listOf<String>()) }
    var turns by remember { mutableStateOf("20") }
    val maxTurns = turns.toIntOrNull()?.coerceIn(1, DEBATE_MAX_TURNS)
    Column(modifier.fillMaxWidth()) {
        Row(
            Modifier.fillMaxWidth().padding(start = 20.dp, end = 8.dp, top = 12.dp, bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("New debate", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
            IconButton(onDismiss) { Icon(PotionIcons.Close, "Close", Modifier.size(18.dp), tint = Potion.colors.muted) }
        }
        Column(
            Modifier.fillMaxWidth().weight(1f, fill = false).verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(top = 8.dp, bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            LabeledField("Topic", topic, "What should they debate?", lines = 3) { topic = it }
            SectionLabel("Who · in speaking order")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                personas.forEach { p -> Member(p, picked.indexOf(p.id)) { picked = toggleMember(picked, p.id) } }
            }
            LabeledField("Max turns (all of them together)", turns, number = true) { turns = it.filter(Char::isDigit).take(3) }
            Text(
                "They speak in rounds and can pass. It closes when, in a round, everyone but whoever opened it passes; when everyone passes; when the coordinator closes it; or when the turns run out.",
                style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted,
            )
        }
        BottomAction("Start debate", { onStart(topic.trim(), picked, maxTurns!!) }, enabled = topic.isNotBlank() && picked.size >= 2 && maxTurns != null)
    }
}

/** Hoja inferior en móvil para abrir un debate en grupo. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NewDebateSheet(
    personas: List<PersonaSummary>,
    onStart: (topic: String, personaIds: List<String>, maxTurns: Int) -> Unit,
    onDismiss: () -> Unit,
) {
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = Potion.colors.surface) {
        NewDebateContent(personas, onStart, onDismiss)
    }
}

/** Una persona que se puede sumar: su número en el orden, si está dentro. */
@Composable
internal fun Member(p: PersonaSummary, index: Int, onClick: () -> Unit) {
    val c = Potion.colors
    val look = PersonaLooks.of(p)
    val on = index >= 0
    Row(
        Modifier.clip(CircleShape).background(if (on) c.surface3 else c.surface2)
            .clickable(role = Role.Checkbox, onClickLabel = if (on) "Remove ${p.name}" else "Add ${p.name}", onClick = onClick)
            .padding(start = 6.dp, end = 14.dp, top = 6.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        PersonaMascot(look, if (on) MascotState.Idle else MascotState.Sleeping, 28.dp, primary = look.primary)
        Text(p.name, style = MaterialTheme.typography.labelLarge, color = if (on) c.fg else c.muted)
        if (on) Box(Modifier.size(20.dp).background(c.primary, CircleShape), contentAlignment = Alignment.Center) {
            Text("${index + 1}", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, color = c.onPrimary)
        }
    }
}
