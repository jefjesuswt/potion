package dev.potion.ui.panel

import androidx.compose.runtime.setValue
import androidx.compose.runtime.getValue
import dev.potion.ui.components.InsetCard
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.data.TranscriptRepository
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.transcript.Transcript
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.label
import dev.potion.ui.persona.toMascot
import dev.potion.ui.components.SegmentChip
import dev.potion.ui.theme.monoFamily

/**
 * Pantalla del agente: qué está haciendo ahora (estado y herramienta en curso) y las últimas líneas
 * de su terminal. Si la sesión lanzó otras (el coordinador), se puede ver la pantalla de cada una.
 */
@Composable
fun AgentScreenView(
    session: SessionSummary,
    children: List<SessionSummary>,
    personas: List<PersonaSummary>,
    transcripts: TranscriptRepository,
    modifier: Modifier = Modifier,
    /** Va tras "Now": la sección del plan (docs/features/plan-review.md). */
    plan: @Composable () -> Unit = {},
) {
    var watching by remember(session.id) { mutableStateOf(session.id) }
    val target = (listOf(session) + children).firstOrNull { it.id == watching } ?: session
    val persona = personas.firstOrNull { it.id == target.personaId }
    val transcript by produceState(Transcript.Empty, target.id) { transcripts.open(target.id).collect { value = it } }

    Column(modifier.fillMaxWidth().verticalScroll(rememberScrollState())) {
        if (children.isNotEmpty()) {
            PanelSection("Watching") {
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    (listOf(session) + children).forEach { s ->
                        val name = personas.firstOrNull { it.id == s.personaId }?.name ?: s.personaId
                        SegmentChip(name, selected = s.id == target.id) { watching = s.id }
                    }
                }
            }
        }
        PanelSection("Now") { StatusCard(target, persona, transcript) }
        PanelSection("Plan") { plan() }
        val entries = terminalEntries(transcript).takeLast(3)
        PanelSection("Terminal", "last commands") {
            if (entries.isEmpty()) PanelEmpty("No commands yet.") else TerminalBox { entries.forEach { TerminalEntryLines(it, maxOutputLines = 4) } }
        }
    }
}

@Composable
private fun StatusCard(s: SessionSummary, persona: PersonaSummary?, transcript: Transcript) {
    val look = PersonaLooks.of(persona)
    val now = currentTool(transcript)
    val last = lastTool(transcript)
    InsetCard { Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        PersonaMascot(look, s.state.toMascot(), 40.dp, primary = look.primary)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text("${persona?.name ?: s.personaId} · ${s.state.label()}", style = MaterialTheme.typography.titleSmall)
            val line = when {
                s.state == dev.potion.shared.protocol.SessionState.Queued -> dev.potion.ui.persona.QUEUED_HINT
                now != null -> now.summary
                last != null -> "Last: ${last.summary}"
                else -> "Hasn't used any tools yet."
            }
            Text(line, style = MaterialTheme.typography.bodySmall.copy(fontFamily = monoFamily()), maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    } }
}
