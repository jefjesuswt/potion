package dev.potion.ui.debate

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.DebateOutcomeStatus
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.components.GroupCard
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.monoFamily
import kotlinx.coroutines.launch

/** Lo que se puede hacer con el resultado. [save] devuelve el error del hub, o null si guardó. */
interface OutcomeActions {
    fun approve()
    fun discard()
    fun redraft()
    suspend fun save(draft: OutcomeDraft): String?
    fun openBoard()
}

/** El resultado de un debate cerrado, en cada uno de sus estados (docs/features/debates.md, estados 3 a 8). */
@Composable
fun DebateOutcomeSection(debate: Debate, personas: List<PersonaSummary>, actions: OutcomeActions, enabled: Boolean = true) {
    val outcome = debate.outcome ?: return
    val moderator = personas.firstOrNull { it.id == outcome.moderatorId }
    val draft = readDraft(debate.goal, outcome.draft)
    when (outcome.status) {
        DebateOutcomeStatus.Drafting -> Row(
            Modifier.testTag("debate_outcome_drafting"), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            val look = PersonaLooks.of(moderator)
            PersonaMascot(look, MascotState.Writing, 32.dp, primary = look.primary)
            Text("${moderator?.name ?: outcome.moderatorId} is drafting the result…", style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted)
        }
        DebateOutcomeStatus.Proposed -> Proposed(debate, draft, actions, enabled)
        DebateOutcomeStatus.Approved -> OutcomeCard("debate_outcome_applied", "Approved", Tone.Ok) {
            Text(appliedLine(outcome.applied), style = MaterialTheme.typography.bodyMedium, color = Potion.colors.ok)
            if (outcome.applied?.cardIds != null) SecondaryPill("Open board", actions::openBoard, Modifier.testTag("debate_outcome_open_board"))
            draft?.let { OutcomeDraftView(debate.goal, it) }
        }
        DebateOutcomeStatus.Discarded -> OutcomeCard("debate_outcome_discarded", "Discarded", Tone.Neutral) {
            draft?.let { Column(Modifier.alpha(0.5f), verticalArrangement = Arrangement.spacedBy(10.dp)) { OutcomeDraftView(debate.goal, it) } }
            SecondaryPill("Draft again", actions::redraft, Modifier.testTag("debate_outcome_redraft"), enabled = enabled)
        }
        DebateOutcomeStatus.Failed -> OutcomeCard("debate_outcome_failed", "Couldn't get a valid result", Tone.Err) {
            outcome.error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted) }
            outcome.raw?.let { RawReply(it) }
            SecondaryPill("Draft again", actions::redraft, Modifier.testTag("debate_outcome_redraft"), enabled = enabled)
        }
    }
}

/** La propuesta: el borrador con «Approve», «Edit» y «Discard», o el editor si lo estás cambiando. */
@Composable
private fun Proposed(debate: Debate, draft: OutcomeDraft?, actions: OutcomeActions, enabled: Boolean) {
    var editing by remember(debate.id) { mutableStateOf(false) }
    var error by remember(debate.id) { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    OutcomeCard("debate_outcome", "Result ready · ${goalLabel(debate.goal)}", Tone.Info) {
        when {
            draft == null -> Text("The draft doesn't match the goal.", style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted)
            editing -> OutcomeEditor(debate.goal, draft, error, onSave = { next ->
                scope.launch {
                    error = actions.save(next)
                    if (error == null) editing = false
                }
            }, onCancel = { editing = false; error = null })
            else -> {
                OutcomeDraftView(debate.goal, draft)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PrimaryPill("Approve", actions::approve, Modifier.testTag("debate_outcome_approve"), enabled = enabled)
                    SecondaryPill("Edit", { editing = true }, Modifier.testTag("debate_outcome_edit"), enabled = enabled)
                    SecondaryPill("Discard", actions::discard, Modifier.testTag("debate_outcome_discard"), enabled = enabled)
                }
            }
        }
    }
}

@Composable
private fun OutcomeCard(tag: String, title: String, tone: Tone, content: @Composable () -> Unit) {
    GroupCard(Modifier.testTag(tag)) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            StatusPill(title, tone)
            content()
        }
    }
}

/** La respuesta cruda del moderador, plegada: solo hace falta para ver por qué no valió. */
@Composable
private fun RawReply(raw: String) {
    var open by remember { mutableStateOf(false) }
    SecondaryPill(if (open) "Hide raw reply" else "Show raw reply", { open = !open }, Modifier.testTag("debate_outcome_raw_toggle"))
    if (open) Text(raw, style = MaterialTheme.typography.bodySmall, fontFamily = monoFamily(), color = Potion.colors.muted)
}
