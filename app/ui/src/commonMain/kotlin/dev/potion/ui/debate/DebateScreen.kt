package dev.potion.ui.debate

import androidx.compose.foundation.ExperimentalFoundationApi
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.DebateGoal
import dev.potion.shared.protocol.DebateStatus
import dev.potion.shared.protocol.DebateTurn
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.components.AgentBubble
import dev.potion.ui.components.ComposerMenu
import dev.potion.ui.components.MenuOption
import dev.potion.ui.components.GroupCard
import dev.potion.ui.components.PromptField
import dev.potion.ui.components.ReadingWidth
import dev.potion.ui.components.UserBubble
import androidx.compose.ui.text.input.TextFieldValue
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.RoundIconButton
import dev.potion.ui.components.ScreenHeader
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.SectionLabel
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.mascot.MascotExpression
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.debateMascotPose
import dev.potion.ui.theme.Potion

/**
 * Un debate: el tema, lo dicho ronda a ronda (o quién pasó), steer humano (en marcha o para reabrir) y cierre.
 * Las mascotas se quedan fijas arriba al bajar. [draft] es lo que va escribiendo quien tiene el turno, en directo.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun DebateScreen(
    debate: Debate,
    personas: List<PersonaSummary>,
    onSteer: (String) -> Unit,
    /** Cerrar: con `true` el moderador redacta el resultado; con `false`, «Close without result». */
    onClose: (withOutcome: Boolean) -> Unit,
    onBack: (() -> Unit)?,
    connected: Boolean = true,
    draft: String? = null,
    outcomeActions: OutcomeActions? = null,
) {
    val c = Potion.colors
    val list = rememberLazyListState()
    val running = debate.status == DebateStatus.Running
    LaunchedEffect(debate.turns.size) { if (debate.turns.isNotEmpty()) list.animateScrollToItem((list.layoutInfo.totalItemsCount - 1).coerceAtLeast(0)) }
    // Mientras escribe, se sigue el texto si ya estabas abajo (si subiste a leer, no te mueve).
    LaunchedEffect(draft) {
        val last = list.layoutInfo.totalItemsCount - 1
        if (draft != null && last >= 0 && (list.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0) >= last - 1) list.scrollToItem(last, Int.MAX_VALUE / 2)
    }
    Column(Modifier.fillMaxSize().background(c.bg)) {
        ScreenHeader("Debate", onBack) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                StatusPill(if (running) "Round ${debate.round + 1}" else "Closed", if (running) Tone.Info else Tone.Neutral)
                if (running) CloseMenu(debate.goal != DebateGoal.Free, connected, onClose)
            }
        }
        Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
            LazyColumn(Modifier.widthIn(max = ReadingWidth).fillMaxSize(), state = list, contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                item(key = "topic") {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        DebateGoalBanner(debate)
                        Text(
                            "${debate.personaIds.size} personas · ${debate.personaTurnCount()}/${debate.maxTurns} turns",
                            style = MaterialTheme.typography.bodySmall,
                            color = c.muted,
                        )
                    }
                }
                // Fondo opaco: el texto pasa por debajo sin verse a través.
                stickyHeader(key = "stage") {
                    Box(Modifier.fillMaxWidth().background(c.bg).padding(vertical = 4.dp).testTag("debate-stage")) { DebateStage(debate, personas) }
                }
                debate.turns.forEachIndexed { i, t ->
                    if (i == 0 || debate.turns[i - 1].round != t.round) item(key = "r${t.round}") { SectionLabel("Round ${t.round + 1}", Modifier.padding(top = 8.dp)) }
                    item(key = "t$i") {
                        if (t.isHuman) HumanSteerBubble(t)
                        else TurnRow(t, personas.firstOrNull { it.id == t.personaId })
                    }
                }
                item(key = "status") {
                    val speaking = debate.speaking?.let { id -> personas.firstOrNull { it.id == id } }
                    if (running && speaking != null) Speaking(speaking, draft)
                    else debate.endedBy?.let { StatusPill(it.label(), Tone.Ok) }
                }
                if (outcomeActions != null && debate.outcome != null) item(key = "outcome") {
                    DebateOutcomeSection(debate, personas, outcomeActions, enabled = connected)
                }
            }
        }
        Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), contentAlignment = Alignment.Center) {
            DebateSteerComposer(
                running = running,
                enabled = connected,
                onSend = onSteer,
                modifier = Modifier.widthIn(max = ReadingWidth),
            )
        }
    }
}

/** Caja para intervenir en el debate (en marcha: llega en el siguiente turno; cerrado: lo reabre y encauza). */
@Composable
private fun DebateSteerComposer(running: Boolean, enabled: Boolean, onSend: (String) -> Unit, modifier: Modifier = Modifier) {
    var text by rememberSaveable(stateSaver = TextFieldValue.Saver) { mutableStateOf(TextFieldValue("")) }
    val canSend = enabled && text.text.isNotBlank()
    fun submit() {
        if (!canSend) return
        onSend(text.text.trim())
        text = TextFieldValue("")
    }
    PromptField(
        text, { text = it },
        placeholder = if (running) "Steer the debate (everyone sees it next turn)…" else "Write to reopen and steer the debate…",
        onEnter = ::submit,
        modifier = modifier,
        enabled = enabled,
        tag = "debate-composer",
        textStyle = MaterialTheme.typography.bodyMedium,
        maxHeight = 160.dp,
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
            RoundIconButton(
                PotionIcons.Send,
                if (running) "Steer debate" else "Reopen debate",
                ::submit,
                Modifier.size(32.dp),
                enabled = canSend,
            )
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
                    PersonaMascot(
                        look,
                        if (active) MascotState.Running else MascotState.Idle,
                        56.dp, primary = look.primary,
                        expression = pose.expression, gaze = pose.look, cue = pose.cue,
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
private fun HumanSteerBubble(t: DebateTurn) {
    val c = Potion.colors
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text("You · steer", style = MaterialTheme.typography.labelSmall, color = c.muted, modifier = Modifier.padding(end = 6.dp))
        UserBubble(t.text, style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
private fun TurnRow(t: DebateTurn, persona: PersonaSummary?) {
    val c = Potion.colors
    val look = PersonaLooks.of(persona)
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        PersonaMascot(
            look, if (t.passed) MascotState.Sleeping else MascotState.Reading, 32.dp,
            primary = look.primary, expression = if (t.passed) MascotExpression.Sleepy else null,
        )
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(persona?.name ?: t.personaId, style = MaterialTheme.typography.labelLarge, color = c.muted)
            if (t.passed) StatusPill("Passed", Tone.Neutral)
            else AgentBubble(t.text)
        }
    }
}

/** Quien tiene el turno: "pensando…" hasta que empieza a escribir; luego, su texto en directo con cursor. */
@Composable
private fun Speaking(p: PersonaSummary, draft: String?) {
    val c = Potion.colors
    val look = PersonaLooks.of(p)
    if (draft == null) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            PersonaMascot(look, MascotState.Thinking, 32.dp, primary = look.primary)
            Text("${p.name} is thinking…", style = MaterialTheme.typography.bodyMedium, color = c.muted)
        }
        return
    }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        PersonaMascot(look, MascotState.Writing, 32.dp, primary = look.primary)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(p.name, style = MaterialTheme.typography.labelLarge, color = c.muted)
            AgentBubble(draft, Modifier.testTag("debate-draft"), streaming = true)
        }
    }
}

/** «Close»: con resultado (el moderador lo redacta) o sin él. Los debates libres antiguos no tienen resultado. */
@Composable
private fun CloseMenu(withGoal: Boolean, enabled: Boolean, onClose: (Boolean) -> Unit) {
    if (!withGoal) return SecondaryPill("Close", { onClose(false) }, enabled = enabled)
    var open by remember { mutableStateOf(false) }
    Box {
        SecondaryPill("Close", { open = true }, Modifier.testTag("debate_close"), enabled = enabled)
        ComposerMenu(open, { open = false }, width = 240.dp) {
            MenuOption("Close and draft the result", modifier = Modifier.testTag("debate_close_with_result")) { open = false; onClose(true) }
            MenuOption("Close without result", modifier = Modifier.testTag("debate_close_no_result")) { open = false; onClose(false) }
        }
    }
}
