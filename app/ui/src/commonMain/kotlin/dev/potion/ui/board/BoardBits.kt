package dev.potion.ui.board

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.VerdictValue
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/** PASS / FAIL / BLOCKED: el texto siempre va con el color (nunca solo color). */
@Composable
fun VerdictChip(v: VerdictValue) {
    val c = Potion.colors
    val (fg, bg) = when (v) {
        VerdictValue.PASS -> c.ok to c.okBg
        VerdictValue.FAIL -> c.err to c.errBg
        VerdictValue.BLOCKED -> c.warn to c.warnBg
    }
    Text(
        v.name, style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold), color = fg,
        modifier = Modifier.background(bg, PotionShapes.pill).padding(horizontal = 8.dp, vertical = 2.dp),
    )
}

/** Etiqueta gris (columna, feature, contadores). */
@Composable
fun Tag(text: String) {
    Text(
        text, style = MaterialTheme.typography.labelSmall, color = Potion.colors.muted,
        modifier = Modifier.background(Potion.colors.surface2, PotionShapes.pill).padding(horizontal = 8.dp, vertical = 2.dp),
    )
}

/** Mascotas de los asignados, solapadas, y sus nombres. [states]: el estado en vivo de alguna (la del owner). */
@Composable
fun Assignees(ids: List<String>, personas: List<PersonaSummary>, showNames: Boolean = true, states: Map<String, MascotState> = emptyMap()) {
    val names = ids.joinToString { id -> personas.firstOrNull { it.id == id }?.name ?: id }
    // Sin nombres (la tarjeta del tablero, que va justa de ancho): solo las mascotas, y los nombres para el lector de pantalla.
    val a11y = if (showNames || ids.isEmpty()) Modifier else Modifier.semantics { contentDescription = names }
    Row(a11y, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy((-6).dp)) {
        ids.forEach { id ->
            val look = PersonaLooks.of(personas.firstOrNull { it.id == id })
            PersonaMascot(look, states[id] ?: MascotState.Idle, 22.dp, primary = look.primary)
        }
    }
    if (showNames || ids.isEmpty()) Text(
        if (ids.isEmpty()) "Unassigned" else names,
        style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted, maxLines = 1,
        modifier = Modifier.padding(start = if (ids.isEmpty()) 0.dp else 6.dp),
    )
}

/** Título pequeño de sección (prototipo: `h3` del detalle). */
@Composable
fun SectionTitle(text: String, content: @Composable () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(text, style = MaterialTheme.typography.labelMedium, color = Potion.colors.muted)
        content()
    }
}
