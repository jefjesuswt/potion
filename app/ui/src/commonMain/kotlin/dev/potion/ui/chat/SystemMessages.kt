package dev.potion.ui.chat

import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.transcript.TranscriptItem
import dev.potion.shared.transcript.VerdictText
import dev.potion.ui.board.VerdictChip
import dev.potion.ui.components.AgentBubble
import dev.potion.ui.components.InsetCard
import dev.potion.ui.components.PillSize
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.theme.Potion

/** Chip de un aviso de Potion según su `topic`; uno desconocido (hub más nuevo) dice «Potion». */
fun potionTopicLabel(topic: String?): String = when (topic) {
    "child_turn" -> "Agent update"
    "gate" -> "Gate"
    "verdict" -> "Review verdict"
    "answers" -> "Answers"
    "review" -> "Review request"
    "arena" -> "Arena"
    "debate" -> "Debate"
    "routine" -> "Routine"
    else -> "Potion"
}

/** El texto del aviso sin el prefijo `[potion] ` que le pone el hub. */
fun potionNoticeText(text: String): String = text.removePrefix("[potion] ")

/** Aviso de Potion: una línea centrada y discreta (chip + primera línea); al tocarla, el texto entero. */
@Composable
internal fun PotionNotice(item: TranscriptItem.User) {
    var open by rememberSaveable(item.key) { mutableStateOf(false) }
    val text = potionNoticeText(item.text)
    val muted = MaterialTheme.typography.bodySmall.copy(color = Potion.colors.muted)
    Column(
        Modifier.fillMaxWidth().testTag("potion_notice").animateContentSize()
            .clickable(role = Role.Button, onClickLabel = if (open) "Collapse" else "Expand") { open = !open }
            .padding(vertical = 2.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            StatusPill(potionTopicLabel(item.from?.topic), Tone.Neutral, size = PillSize.Small)
            Text(text.lineSequence().first(), style = muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (open) Text(text, style = muted, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 4.dp))
    }
}

/** Mensaje que otro agente le manda a esta sesión: a la izquierda, con su mascota y su nombre encima. */
@Composable
internal fun AgentMessage(item: TranscriptItem.User, personas: List<PersonaSummary>) {
    val id = item.from?.personaId.orEmpty()
    val persona = personas.firstOrNull { it.id == id }
    val look = PersonaLooks.of(persona)
    Column(Modifier.fillMaxWidth().testTag("agent_message"), horizontalAlignment = Alignment.Start) {
        Row(Modifier.padding(start = 4.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            PersonaMascot(look, MascotState.Idle, 20.dp, primary = look.primary)
            Text(persona?.name ?: id, style = MaterialTheme.typography.labelMedium)
        }
        AgentBubble(item.text, maxWidth = 560.dp)
    }
}

/** Veredicto del revisor como tarjeta: insignia PASS/FAIL/BLOCKED y su motivo. */
@Composable
internal fun VerdictCard(v: VerdictText) {
    InsetCard(
        Modifier.widthIn(max = 560.dp).testTag("verdict_card"),
        padding = PaddingValues(horizontal = 12.dp, vertical = 10.dp), spacing = 6.dp,
    ) {
        VerdictChip(v.verdict)
        if (v.reason.isNotBlank()) Text(v.reason, style = MaterialTheme.typography.bodyMedium)
    }
}
