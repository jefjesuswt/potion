package dev.potion.ui.sessions

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.session.SessionActivity
import dev.potion.ui.board.ago
import dev.potion.ui.chat.sessionLabel
import dev.potion.ui.components.ListRow
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.RowDensity
import dev.potion.ui.components.ScreenHeader
import dev.potion.ui.components.SegmentChip
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.persona.label
import dev.potion.ui.persona.listMascot
import dev.potion.ui.theme.Potion
import kotlin.time.Clock

/** Fila fija arriba de tu lista: abre las tareas de agentes y dice cuántas trabajan ahora. */
@Composable
fun AgentTasksRow(tasks: List<SessionSummary>, onClick: () -> Unit, modifier: Modifier = Modifier) {
    ListRow(
        "Agent tasks", onClick,
        modifier = modifier.testTag("agent_tasks"),
        subtitle = runningLabel(tasks),
        leading = { Icon(PotionIcons.Layers, null, Modifier.size(24.dp), tint = Potion.colors.muted) },
        density = RowDensity.Media,
        shape = RectangleShape,
    )
}

/** Lo que la lista de tareas necesita para pintar cada fila. */
data class AgentTasksModel(
    /** Las tareas, ya filtradas por environment y ordenadas ([agentTasks]). */
    val tasks: List<SessionSummary>,
    /** Todas las sesiones, para saber quién lanzó cada tarea. */
    val sessions: List<SessionSummary>,
    val personas: List<PersonaSummary>,
    val pendingBySession: Map<String, Int> = emptyMap(),
    val activities: Map<String, SessionActivity> = emptyMap(),
)

/** Lista de tareas de agentes (`agent_tasks_list`) con chips de persona; tocar una abre su chat. */
@Composable
fun AgentTasksScreen(model: AgentTasksModel, onOpen: (SessionSummary) -> Unit, onBack: (() -> Unit)?, modifier: Modifier = Modifier) {
    var persona by remember { mutableStateOf<String?>(null) }
    val now = Clock.System.now().toEpochMilliseconds()
    val shown = tasksOfPersona(model.tasks, persona, model.sessions)
    Column(modifier.fillMaxSize()) {
        ScreenHeader("Agent tasks", onBack)
        Row(
            Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SegmentChip("All", selected = persona == null) { persona = null }
            taskPersonas(model.tasks, model.sessions, model.personas).forEach { p ->
                SegmentChip(p.name, selected = persona == p.id, modifier = Modifier.testTag("agent_tasks_persona")) {
                    persona = if (persona == p.id) null else p.id
                }
            }
        }
        LazyColumn(Modifier.weight(1f).testTag("agent_tasks_list")) {
            items(shown, key = { it.id }) { s -> TaskRow(s, model, ago(s.updatedAt, now)) { onOpen(s) } }
        }
    }
}

@Composable
private fun TaskRow(s: SessionSummary, model: AgentTasksModel, time: String, onClick: () -> Unit) {
    val persona = model.personas.firstOrNull { it.id == s.personaId }
    val pending = (model.pendingBySession[s.id] ?: 0) > 0
    val state = if (pending) "Waiting for you" else s.state.label()
    ListRow(
        sessionLabel(s), onClick,
        modifier = Modifier.testTag("agent_task_row_${s.id}"),
        subtitle = listOfNotNull(persona?.name, state, taskOrigin(s, model.sessions, model.personas)).joinToString(" · "),
        subtitleColor = if (pending) Potion.colors.warn else Potion.colors.muted,
        meta = time,
        leading = persona?.let { p ->
            { PersonaMascot(PersonaLooks.of(p), model.activities[s.id]?.listMascot() ?: s.state.listMascot(), 44.dp) }
        },
        density = RowDensity.Media,
        shape = RectangleShape,
    )
}
