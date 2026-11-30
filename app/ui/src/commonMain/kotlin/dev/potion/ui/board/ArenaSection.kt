package dev.potion.ui.board

import dev.potion.ui.components.InsetCard
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.Arena
import dev.potion.shared.protocol.ArenaAttempt
import dev.potion.shared.protocol.ArenaStatus
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.GateStatus
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.components.PotionDialog
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import dev.potion.ui.debate.Member
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.monoFamily

/** Lo que el detalle de una tarjeta hace con su arena. */
class ArenaActions(
    val onStart: (List<String>) -> Unit = {},
    val onPromote: (ArenaAttempt) -> Unit = {},
    val onDiscard: () -> Unit = {},
    val onOpenSession: (String) -> Unit = {},
)

/** La arena se lanza desde Backlog o Ready, y no si ya hay una abierta. */
fun canStartArena(card: Card): Boolean =
    (card.status == CardStatus.Backlog || card.status == CardStatus.Ready) && card.arena?.open != true

/** "Arena…" en el detalle: elige 2 o 3 personas que harán la tarjeta a la vez, cada una en su worktree. */
@Composable
fun ArenaButton(personas: List<PersonaSummary>, onStart: (List<String>) -> Unit) {
    var open by remember { mutableStateOf(false) }
    SecondaryPill("Arena…", { open = true }, Modifier.testTag("arena_start"))
    if (open) ArenaDialog(personas, { open = false; onStart(it) }, { open = false })
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ArenaDialog(personas: List<PersonaSummary>, onStart: (List<String>) -> Unit, onDismiss: () -> Unit) {
    var picked by remember { mutableStateOf(listOf<String>()) }
    PotionDialog(
        "Arena", onDismiss,
        actions = {
            SecondaryPill("Cancel", onDismiss)
            PrimaryPill("Start ${picked.size} attempts", { onStart(picked) }, Modifier.testTag("arena_go"), enabled = picked.size in 2..3)
        },
    ) { mod ->
        Column(mod, verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(
                "Pick 2 or 3 personas. Each one does this card in its own worktree, at the same time. " +
                    "When all finish, the reviewer scores them blind and you keep one.",
                style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted,
            )
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                personas.filter { it.role != "coordinador" }.forEach { p ->
                    val i = picked.indexOf(p.id)
                    Member(p, i) { picked = if (i >= 0) picked - p.id else if (picked.size < 3) picked + p.id else picked }
                }
            }
        }
    }
}

/** Los intentos de la arena, uno debajo de otro (también en el móvil): gates, diff y la nota del juez. */
@Composable
fun ArenaSection(arena: Arena, personas: List<PersonaSummary>, onPromote: (ArenaAttempt) -> Unit, onDiscard: () -> Unit, onOpenSession: (String) -> Unit) {
    SectionTitle("Arena · ${arenaLine(arena, personas)}") {
        arena.attempts.forEach { a -> AttemptCard(arena, a, personas.firstOrNull { it.id == a.personaId }, onPromote, onOpenSession) }
        arena.error?.let { Text("The judge didn't answer: $it", style = MaterialTheme.typography.bodySmall, color = Potion.colors.warn) }
        if (arena.open) SecondaryPill("Discard all", onDiscard, Modifier.testTag("arena_discard"))
    }
}

@Composable
private fun AttemptCard(arena: Arena, a: ArenaAttempt, persona: PersonaSummary?, onPromote: (ArenaAttempt) -> Unit, onOpenSession: (String) -> Unit) {
    val c = Potion.colors
    val winner = a.id == (arena.promotedId ?: arena.winnerId)
    InsetCard(Modifier.testTag("arena_attempt_${a.id}"), color = c.surface, border = if (winner) c.ok else null, spacing = 6.dp) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            persona?.let { val look = PersonaLooks.of(it); PersonaMascot(look, if (a.done) MascotState.Idle else MascotState.Running, 32.dp, primary = look.primary) }
            Column(Modifier.weight(1f)) {
                Text(persona?.name ?: a.personaId, style = MaterialTheme.typography.titleSmall)
                Text(a.branch, style = MaterialTheme.typography.bodySmall.copy(fontFamily = monoFamily()), color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            a.score?.let { StatusPill("${it.toInt()}/10", if (winner) Tone.Ok else Tone.Neutral) }
        }
        Text(attemptFacts(a), style = MaterialTheme.typography.bodySmall, color = c.muted)
        a.reason?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            SecondaryPill("Open chat", { onOpenSession(a.sessionId) })
            if (arena.open) PrimaryPill("Keep this one", { onPromote(a) }, Modifier.testTag("promote_${a.id}"))
        }
    }
}

/** Gates y diff de un intento en una línea: "Gates 3/3 ✓ · +12 −4", o "Working…". */
fun attemptFacts(a: ArenaAttempt): String {
    if (!a.done) return "Working…"
    val gates = a.gateRun?.let(::gateSummary) ?: "No harness"
    return "$gates · +${a.added ?: 0} −${a.removed ?: 0}"
}

/**
 * Arena decidida (0044): el juez solo compara intentos con gates en verde. Un ganador sin nota ganó sin juez
 * (fue el único en verde); sin ganador y sin ningún intento en verde, no hubo nada que juzgar.
 */
private fun decidedLine(arena: Arena, winner: String?): String {
    val w = arena.attempts.firstOrNull { it.id == arena.winnerId }
    return when {
        winner != null && w?.score == null -> "only $winner passed the gates"
        winner != null -> "judge picks $winner"
        arena.attempts.none { it.gateRun == null || it.gateRun?.status == GateStatus.Passed } -> "no attempt passed the gates"
        else -> "tie: your call"
    }
}

/** En qué va la arena, para el título de la sección. */
fun arenaLine(arena: Arena, personas: List<PersonaSummary>): String {
    fun name(id: String?) = arena.attempts.firstOrNull { it.id == id }?.let { a -> personas.firstOrNull { it.id == a.personaId }?.name ?: a.personaId }
    return when (arena.status) {
        ArenaStatus.Running -> "${arena.attempts.count { it.done }}/${arena.attempts.size} done"
        ArenaStatus.Judging -> "judging…"
        ArenaStatus.Decided -> decidedLine(arena, name(arena.winnerId))
        ArenaStatus.Promoted -> "kept ${name(arena.promotedId)}"
        ArenaStatus.Discarded -> "discarded"
    }
}
