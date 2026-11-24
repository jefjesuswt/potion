package dev.potion.ui.panel

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.data.WorkspaceRepository
import dev.potion.shared.protocol.MemoryNote
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.protocol.WorkspaceChanges
import dev.potion.ui.chat.CONTEXT_WINDOW_TOKENS
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.chat.contextFraction
import dev.potion.ui.chat.effortLabel
import dev.potion.ui.chat.modeLabel
import dev.potion.ui.chat.modelLabel
import dev.potion.ui.chat.sessionLabel
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.label
import dev.potion.ui.persona.toMascot
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import dev.potion.ui.theme.monoFamily

/**
 * Entorno (prototipo: vista "Entorno"): dónde trabaja la sesión, cuánto contexto lleva,
 * la memoria de la persona y las tareas en segundo plano (sesiones que lanzó).
 */
@Composable
fun EnvironmentView(
    session: SessionSummary,
    persona: PersonaSummary?,
    contextTokens: Long,
    children: List<SessionSummary>,
    personas: List<PersonaSummary>,
    workspace: WorkspaceRepository,
    refreshKey: Int,
    onOpenSession: (String) -> Unit,
    modifier: Modifier = Modifier,
    /** Salud del repo (con "Harden repo"); vacío en los tests que no la necesitan. */
    health: @Composable () -> Unit = {},
) {
    val changes by produceState<WorkspaceChanges?>(null, session.id, refreshKey) { value = runCatching { workspace.changes(session.id) }.getOrNull() }
    val memory by produceState<List<MemoryNote>?>(null, session.personaId) { value = runCatching { workspace.memory(session.personaId) }.getOrNull() }

    Column(modifier.fillMaxWidth().verticalScroll(rememberScrollState())) {
        PanelSection("Environment") {
            Fact("Folder", session.projectDir.substringAfterLast('/').ifEmpty { "/" }, session.projectDir)
            Fact("Branch", changes?.let { c -> if (c.isGit) c.branch ?: "detached" else "not a git repo" } ?: "…")
            Fact("Model", "${modelLabel(session.model)} · ${effortLabel(session.effort)} · ${modeLabel(session.permissionMode)}")
        }
        health()
        val pct = (contextFraction(contextTokens) * 100).toInt()
        PanelSection("Context", "$pct% · ${contextTokens / 1000}k / ${CONTEXT_WINDOW_TOKENS / 1000}k") { ContextBar(contextFraction(contextTokens)) }
        PanelSection("${persona?.name ?: "Persona"}'s memory", memory?.let { "${it.size} note" + if (it.size == 1) "" else "s" }) {
            val notes = memory
            when {
                notes == null -> PanelEmpty("Loading…")
                notes.isEmpty() -> PanelEmpty("No notes yet. ${persona?.name ?: "The persona"} saves what it learns in its MEMORY.md.")
                else -> notes.forEach { NoteRow(it) }
            }
        }
        PanelSection("Background tasks", if (children.isEmpty()) null else "${children.size}") {
            if (children.isEmpty()) PanelEmpty("This session hasn't started any others.")
            children.forEach { child -> ChildRow(child, personas.firstOrNull { it.id == child.personaId }) { onOpenSession(child.id) } }
        }
    }
}

@Composable
private fun Fact(label: String, value: String, detail: String? = null) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(label, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 1.dp).fillMaxWidth(0.25f))
        Column(Modifier.weight(1f)) {
            Text(value, style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (detail != null && detail != value) Text(detail, style = MaterialTheme.typography.bodySmall.copy(fontFamily = monoFamily()), maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun ContextBar(fraction: Float) {
    val c = Potion.colors
    Box(Modifier.fillMaxWidth().height(8.dp).background(c.surface3, PotionShapes.pill)) {
        Box(Modifier.fillMaxWidth(fraction.coerceAtLeast(0.01f)).fillMaxHeight().background(if (fraction > 0.8f) c.warnFill else c.fg, PotionShapes.pill))
    }
}

@Composable
private fun NoteRow(n: MemoryNote) {
    Column(Modifier.fillMaxWidth().background(Potion.colors.surface2, PotionShapes.sm).padding(horizontal = 12.dp, vertical = 8.dp)) {
        Text(n.title, style = MaterialTheme.typography.bodyMedium)
        if (n.hook.isNotBlank()) Text(n.hook, style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
private fun ChildRow(s: SessionSummary, persona: PersonaSummary?, onClick: () -> Unit) {
    val look = PersonaLooks.of(persona)
    Row(
        Modifier.fillMaxWidth().background(Potion.colors.surface2, PotionShapes.sm).clickable(role = Role.Button, onClickLabel = "Open session", onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        PersonaMascot(look, s.state.toMascot(), 22.dp)
        Column(Modifier.weight(1f)) {
            Text(sessionLabel(s), style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("${persona?.name ?: s.personaId} · ${s.state.label()}", style = MaterialTheme.typography.bodySmall)
        }
    }
}
