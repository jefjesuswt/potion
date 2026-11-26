package dev.potion.ui.chat

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.QuestionAnswer
import dev.potion.shared.protocol.QuestionSet
import dev.potion.shared.protocol.QuestionSetStatus
import dev.potion.ui.components.GroupCard
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.SectionLabel
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/**
 * Preguntas del agente (AskUserQuestion o la herramienta `clarify`, docs/features/clarify.md): un formulario
 * mientras está pendiente, que se envía de una vez, y de solo lectura una vez respondido o caducado.
 */
@Composable
fun QuestionCard(
    set: QuestionSet,
    persona: PersonaSummary?,
    onSubmit: (Map<String, QuestionAnswer>) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = Potion.colors
    val pending = set.status == QuestionSetStatus.Pending
    var form by remember(set.id) { mutableStateOf(QuestionForm()) }
    val border = if (pending) Modifier.border(1.dp, c.warnFill.copy(alpha = 0.5f), PotionShapes.lg) else Modifier
    GroupCard(modifier.then(border).testTag("questions_card_${set.id}").semantics { if (pending) liveRegion = LiveRegionMode.Polite }) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            val look = PersonaLooks.of(persona)
            PersonaMascot(look, if (pending) MascotState.WaitingPermission else MascotState.Idle, 32.dp, primary = look.primary)
            Text(
                set.title ?: persona?.let { "${it.name} has questions for you" } ?: "Questions for you",
                Modifier.weight(1f), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold,
            )
            when (set.status) {
                QuestionSetStatus.Pending -> StatusPill("Waiting for your answer", Tone.Warn)
                QuestionSetStatus.Answered -> StatusPill("Answered", Tone.Ok)
                QuestionSetStatus.Expired -> StatusPill("Expired", Tone.Neutral)
            }
        }
        set.subtitle?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = c.muted) }
        Text("${set.questions.count { it.decided == null }} questions", style = MaterialTheme.typography.bodySmall, color = c.muted)
        var group: String? = null
        set.questions.forEach { q ->
            if (q.group != null && q.group != group) {
                group = q.group
                SectionLabel(q.group!!, Modifier.padding(start = 4.dp, top = 4.dp))
            }
            if (pending && q.decided == null) PendingQuestion(set.id, q, form) { form = it }
            else ReadOnlyQuestion(q, set.answers?.get(q.id))
        }
        if (pending) {
            Column(Modifier.align(Alignment.End)) {
                // Si el hub lo rechaza, el error sale como aviso y el formulario sigue aquí para corregirlo.
                PrimaryPill("Send answers", { onSubmit(form.answers(set)) }, Modifier.height(44.dp).testTag("questions_submit_${set.id}"))
            }
        }
    }
}
