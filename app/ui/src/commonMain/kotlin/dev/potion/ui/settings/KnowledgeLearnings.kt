package dev.potion.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.HubError
import dev.potion.shared.protocol.MemoryProposalDecision
import dev.potion.shared.protocol.MemoryProposalStatus
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.components.Banner
import dev.potion.ui.components.EmptyHint
import dev.potion.ui.components.GroupCard
import dev.potion.ui.components.InsetCard
import dev.potion.ui.components.PillSize
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.SectionLabel
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import kotlinx.coroutines.launch

/** True cuando el hub rechaza aprobar una propuesta porque el MEMORY.md de la persona llegó a su tope. */
fun isMemoryFullError(error: Throwable): Boolean =
    (error is HubError && error.code == "memory_full") || isMemoryFullMessage(error.message.orEmpty())

fun isMemoryFullMessage(msg: String): Boolean {
    val low = msg.lowercase()
    return "memory.md is full" in low || "memory_max" in low || "la memoria no cabe" in low
}

/** Aviso cuando una propuesta de reflect compacta líneas existentes de MEMORY.md. */
fun compactionNotice(replaces: List<String>): String? = when (replaces.size) {
    0 -> null
    1 -> "Replaces 1 line"
    else -> "Replaces ${replaces.size} lines"
}

/** Bandeja "Learnings to review" dentro de Ajustes → Knowledge (`docs/features/memoria-reflect.md`). */
@Composable
internal fun LearningsSection(
    personas: List<PersonaSummary>,
    knowledge: KnowledgeAccess,
    onApproved: (String) -> Unit,
    onMemoryFull: (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val c = Potion.colors
    val proposals by knowledge.proposals.collectAsState()
    val pending = remember(proposals) { proposals.filter { it.status == MemoryProposalStatus.Pending } }
    var error by remember(knowledge) { mutableStateOf<String?>(null) }
    var reflecting by remember(knowledge) { mutableStateOf(false) }
    var resolvingId by remember(knowledge) { mutableStateOf<String?>(null) }

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            SectionLabel("Learnings to review")
            SecondaryPill(
                "Look for learnings",
                onClick = {
                    reflecting = true
                    scope.launch {
                        runCatching { knowledge.reflect() }
                            .onSuccess { error = null }
                            .onFailure { error = it.message ?: "Failed to look for learnings." }
                        reflecting = false
                    }
                },
                modifier = Modifier.testTag("memory_reflect_run"),
                enabled = !reflecting,
            )
        }
        GroupCard {
            error?.let { Banner(Tone.Err, Modifier.testTag("memory_proposals_error"), text = it, compact = true) }
            if (pending.isEmpty()) {
                EmptyHint("No learnings to review", Modifier.testTag("memory_proposals_empty"))
            } else {
                Column(Modifier.testTag("memory_proposals_list"), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    pending.forEach { proposal ->
                        val personaName = personas.firstOrNull { it.id == proposal.personaId }?.name ?: proposal.personaId
                        val busy = resolvingId == proposal.id
                        fun resolve(decision: MemoryProposalDecision) {
                            resolvingId = proposal.id
                            scope.launch {
                                runCatching { knowledge.resolveProposal(proposal.id, decision) }
                                    .onSuccess {
                                        error = null
                                        if (decision == MemoryProposalDecision.Approve) onApproved(proposal.personaId)
                                    }
                                    .onFailure { err ->
                                        if (decision == MemoryProposalDecision.Approve && isMemoryFullError(err)) {
                                            error = "MEMORY.md of $personaName is full: trim it above first"
                                            onMemoryFull(proposal.personaId)
                                        } else {
                                            error = err.message ?: "Failed to update proposal."
                                        }
                                    }
                                if (resolvingId == proposal.id) resolvingId = null
                            }
                        }
                        InsetCard(Modifier.testTag("memory_proposal_${proposal.id}"), color = c.surface2, shape = PotionShapes.sm, border = c.border, spacing = 6.dp) {
                            Text(proposal.line, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
                            Text(proposal.reason, style = MaterialTheme.typography.bodySmall, color = c.muted)
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text("Persona: $personaName", style = MaterialTheme.typography.labelSmall, color = c.muted)
                                compactionNotice(proposal.replaces)?.let { notice ->
                                    StatusPill(notice, Tone.Info, Modifier.testTag("memory_proposal_replaces_${proposal.id}"), size = PillSize.Small)
                                }
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                PrimaryPill("Approve", { resolve(MemoryProposalDecision.Approve) }, Modifier.testTag("memory_approve_${proposal.id}"), enabled = !busy)
                                SecondaryPill("Reject", { resolve(MemoryProposalDecision.Reject) }, Modifier.testTag("memory_reject_${proposal.id}"), enabled = !busy)
                            }
                        }
                    }
                }
            }
        }
    }
}
