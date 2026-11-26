package dev.potion.ui.chat

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.OTHER_OPTION_ID
import dev.potion.shared.protocol.Question
import dev.potion.shared.protocol.QuestionAnswer
import dev.potion.shared.protocol.QuestionOption
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

private val OTHER = QuestionOption(OTHER_OPTION_ID, "Other: I'll write it below")

/** Id, título (★ si es clave), etiqueta corta y contexto: lo común a pendiente y respondida. */
@Composable
private fun QuestionShell(q: Question, content: @Composable () -> Unit) {
    val c = Potion.colors
    Column(
        Modifier.fillMaxWidth().background(c.surface2, PotionShapes.md).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Top) {
            Text(q.id, style = MaterialTheme.typography.labelMedium, color = c.muted, fontWeight = FontWeight.SemiBold)
            Text(
                if (q.key == true) "★ ${q.title}" else q.title,
                Modifier.weight(1f), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold,
            )
            q.header?.let { StatusPill(it, Tone.Neutral) }
            if (q.decided != null) StatusPill("Decided", Tone.Ok)
        }
        q.context?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.muted) }
        content()
    }
}

@Composable
private fun OptionText(o: QuestionOption) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(o.text, style = MaterialTheme.typography.bodyMedium)
            if (o.recommended == true) StatusPill("Recommended", Tone.Info)
        }
        o.detail?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted) }
    }
}

/** Controles de una pregunta pendiente: radios o casillas (con «Otra» al final) y la nota. */
@Composable
fun PendingQuestion(setId: String, q: Question, form: QuestionForm, onForm: (QuestionForm) -> Unit) {
    QuestionShell(q) {
        val chosen = form.chosen(q)
        val options = if (q.options.isEmpty()) emptyList() else q.options + OTHER
        options.forEach { o ->
            val checked = o.id in chosen
            val tag = Modifier.testTag("q_${setId}_${q.id}_${o.id}")
            val pick = { onForm(form.toggle(q, o.id)) }
            Row(
                if (q.multiple == true) tag.toggleable(checked, role = Role.Checkbox, onValueChange = { pick() })
                else tag.selectable(checked, role = Role.RadioButton, onClick = pick),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                if (q.multiple == true) Checkbox(checked, null) else RadioButton(checked, null)
                OptionText(o)
            }
        }
        OutlinedTextField(
            form.note(q), { onForm(form.withNote(q, it)) },
            placeholder = { Text(if (q.options.isEmpty()) "Your answer" else "Note (optional) or your own answer") },
            modifier = Modifier.fillMaxWidth().testTag("q_note_${setId}_${q.id}"),
        )
    }
}

/** Una pregunta decidida, o respondida / caducada, sin controles. */
@Composable
fun ReadOnlyQuestion(q: Question, answer: QuestionAnswer?) {
    QuestionShell(q) {
        val c = Potion.colors
        when {
            q.decided != null -> Text(q.decided!!, style = MaterialTheme.typography.bodyMedium)
            answer == null -> Text("No answer", style = MaterialTheme.typography.bodyMedium, color = c.muted)
            else -> {
                val chosen = answer.options.filter { it != OTHER_OPTION_ID }.map { id -> q.options.firstOrNull { it.id == id }?.text ?: id }
                if (chosen.isNotEmpty()) Text("→ ${chosen.joinToString(" + ")}", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
                if (answer.note.isNotEmpty()) Text(answer.note, style = MaterialTheme.typography.bodyMedium, color = c.muted)
            }
        }
    }
}
