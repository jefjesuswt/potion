package dev.potion.ui.debate

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.DebateStatus
import dev.potion.shared.protocol.DebateTurn
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.components.BottomAction
import dev.potion.ui.components.GroupCard
import dev.potion.ui.components.ScreenHeader
import dev.potion.ui.components.SectionLabel
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.mascot.MascotExpression
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.debateMascotPose
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/** Un debate: el tema, lo dicho ronda a ronda (o quién pasó), a quién le toca y, al final, por qué se cerró. */
@Composable
fun DebateScreen(debate: Debate, personas: List<PersonaSummary>, onClose: () -> Unit, onBack: (() -> Unit)?) {
    val c = Potion.colors
    val list = rememberLazyListState()
    val running = debate.status == DebateStatus.Running
    LaunchedEffect(debate.turns.size) { if (debate.turns.isNotEmpty()) list.animateScrollToItem((list.layoutInfo.totalItemsCount - 1).coerceAtLeast(0)) }
    Column(Modifier.fillMaxSize().background(c.bg)) {
        ScreenHeader("Debate", onBack) {
            StatusPill(if (running) "Round ${debate.round + 1}" else "Closed", if (running) Tone.Info else Tone.Neutral)
        }
        Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
            LazyColumn(Modifier.widthIn(max = 760.dp).fillMaxSize(), state = list, contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                item(key = "topic") {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(debate.topic, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                            Text("${debate.personaIds.size} personas · up to ${debate.maxTurns} turns", style = MaterialTheme.typography.bodySmall, color = c.muted)
                        }
                        DebateStage(debate, personas)
                    }
                }
                debate.turns.forEachIndexed { i, t ->
                    if (i == 0 || debate.turns[i - 1].round != t.round) item(key = "r${t.round}") { SectionLabel("Round ${t.round + 1}", Modifier.padding(top = 8.dp)) }
                    item(key = "t$i") { TurnRow(t, personas.firstOrNull { it.id == t.personaId }) }
                }
                item(key = "status") {
                    val speaking = debate.speaking?.let { id -> personas.firstOrNull { it.id == id } }
                    if (running && speaking != null) Speaking(speaking)
                    else debate.endedBy?.let { StatusPill(it.label(), Tone.Ok) }
                }
            }
        }
        if (running) Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
            BottomAction("Close debate", onClose, Modifier.widthIn(max = 760.dp))
        }
    }
}

/** Escenario del debate: las mascotas participantes se miran y reaccionan a cada turno. */
@Composable
private fun DebateStage(debate: Debate, personas: List<PersonaSummary>) {
    val c = Potion.colors
    val running = debate.status == DebateStatus.Running
    GroupCard {
        Row(
            Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(20.dp, Alignment.CenterHorizontally),
            verticalAlignment = Alignment.Bottom,
        ) {
            debate.personaIds.forEachIndexed { i, id ->
                val p = personas.firstOrNull { it.id == id }
                val look = PersonaLooks.of(p)
                val pose = debateMascotPose(debate, id, i)
                val active = running && debate.speaking == id
                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Mascot(
                        look.shape, look.color,
                        if (active) MascotState.Running else MascotState.Idle,
                        56.dp, primary = look.primary,
                        expression = pose.expression, look = pose.look, cue = pose.cue,
                    )
                    Text(
                        p?.name ?: id,
                        style = MaterialTheme.typography.labelMedium,
                        color = if (active) c.info else c.muted,
                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                    )
                }
            }
        }
    }
}

@Composable
private fun TurnRow(t: DebateTurn, persona: PersonaSummary?) {
    val c = Potion.colors
    val look = PersonaLooks.of(persona)
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Mascot(
            look.shape, look.color, if (t.passed) MascotState.Sleeping else MascotState.Reading, 32.dp,
            primary = look.primary, expression = if (t.passed) MascotExpression.Sleepy else null,
        )
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(persona?.name ?: t.personaId, style = MaterialTheme.typography.labelLarge, color = c.muted)
            if (t.passed) StatusPill("Passed", Tone.Neutral)
            else Text(
                t.text, style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.fillMaxWidth().background(c.surface, PotionShapes.lg).padding(horizontal = 14.dp, vertical = 10.dp),
            )
        }
    }
}

@Composable
private fun Speaking(p: PersonaSummary) {
    val look = PersonaLooks.of(p)
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Mascot(look.shape, look.color, MascotState.Running, 32.dp, primary = look.primary, expression = MascotExpression.Focused)
        Text("${p.name} is thinking…", style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted)
    }
}
