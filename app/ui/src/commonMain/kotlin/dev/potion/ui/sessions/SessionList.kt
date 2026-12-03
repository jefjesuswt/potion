package dev.potion.ui.sessions

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.session.SessionActivity
import dev.potion.ui.board.ago
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.chat.modelLabel
import dev.potion.ui.chat.sessionLabel
import dev.potion.ui.components.EmptyHint
import dev.potion.ui.components.IconAction
import dev.potion.ui.components.ListRow
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.debate.DebateItem
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.markdown.MdBlock
import dev.potion.ui.markdown.MdInline
import dev.potion.ui.markdown.parseInline
import dev.potion.ui.markdown.parseMarkdown
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.QUEUED_HINT
import dev.potion.ui.persona.label
import dev.potion.ui.persona.listMascot
import dev.potion.ui.persona.roleLabel
import dev.potion.ui.persona.toMascot
import dev.potion.ui.persona.toMascotState
import dev.potion.ui.theme.Potion
import kotlin.time.Clock

private val IMG_MD = Regex("""!\[([^\]]*)]\([^)]*\)""")
private val TRUNCATED_LINK = Regex("""\[([^\]]+)]\([^)]*$""")
private val STRAY_DELIMS = Regex("""`+|\*\*|__|~~""")
private val MULTI_WS = Regex("""\s+""")

/** Texto plano de una línea para vistas previas y búsqueda: quita markdown y colapsa espacios. */
fun plainPreview(markdown: String): String {
    if (markdown.isBlank()) return ""
    val out = StringBuilder()
    fun add(s: String) { if (s.isNotBlank()) { if (out.isNotEmpty()) out.append(' '); out.append(s) } }
    fun nodes(list: List<MdInline>, b: StringBuilder) {
        for (n in list) when (n) {
            is MdInline.Text -> b.append(n.text.replace(TRUNCATED_LINK, "$1").replace(STRAY_DELIMS, ""))
            is MdInline.Code -> b.append(n.code)
            is MdInline.Bold -> nodes(n.children, b)
            is MdInline.Italic -> nodes(n.children, b)
            is MdInline.BoldItalic -> nodes(n.children, b)
            is MdInline.Strike -> nodes(n.children, b)
            is MdInline.Link -> nodes(n.label, b)
        }
    }
    fun inline(raw: String) = add(buildString { nodes(parseInline(raw.replace(IMG_MD, "$1")), this) })
    fun blocks(list: List<MdBlock>) {
        for (b in list) when (b) {
            is MdBlock.Heading -> inline(b.text)
            is MdBlock.Paragraph -> inline(b.text)
            is MdBlock.CodeBlock -> add(b.code)
            is MdBlock.BlockQuote -> blocks(b.blocks)
            is MdBlock.BulletList -> b.items.forEach { inline(it.text) }
            is MdBlock.OrderedList -> b.items.forEach { inline(it.text) }
            is MdBlock.Table -> { b.headers.forEach(::inline); b.rows.forEach { it.forEach(::inline) } }
            MdBlock.ThematicBreak -> Unit
        }
    }
    blocks(parseMarkdown(markdown))
    return out.toString().replace(MULTI_WS, " ").trim()
}

/** Una persona con sus sesiones (las más recientes primero). */
data class PersonaGroup(val persona: PersonaSummary, val sessions: List<SessionSummary>) {
    /** La mascota de la persona muestra su sesión más urgente: esperar permiso es la señal más visible. */
    val headline: SessionState? get() = sessions.map { it.state }.minByOrNull { urgency.indexOf(it) }

    companion object {
        private val urgency = listOf(
            SessionState.WaitingPermission, SessionState.Error, SessionState.Running, SessionState.Starting,
            SessionState.Queued, SessionState.Idle, SessionState.Stopped,
        )

        /** Coordinador primero; luego el resto por actividad reciente. */
        fun build(personas: List<PersonaSummary>, sessions: List<SessionSummary>): List<PersonaGroup> =
            personas.map { p -> PersonaGroup(p, sessions.filter { it.personaId == p.id }) }
                .sortedWith(compareBy<PersonaGroup> { it.persona.role != "coordinador" }.thenByDescending { g -> g.sessions.maxOfOrNull { it.updatedAt } ?: 0L })
    }
}

/**
 * Búsqueda del sidebar: una persona que coincide (nombre, rol o modelo) sale con todas sus sesiones;
 * si solo coinciden algunas sesiones (título o proyecto), sale con esas.
 */
fun filterGroups(groups: List<PersonaGroup>, query: String): List<PersonaGroup> {
    val q = query.trim()
    if (q.isEmpty()) return groups
    fun String.hit() = contains(q, ignoreCase = true)
    return groups.mapNotNull { g ->
        val p = g.persona
        if (p.name.hit() || p.role.hit() || roleLabel(p.role).hit() || p.model.hit()) g
        else g.sessions.filter {
            sessionLabel(it).hit() || it.title.hit() || it.projectDir.hit() || plainPreview(it.preview.orEmpty()).hit()
        }.takeIf { it.isNotEmpty() }?.let { g.copy(sessions = it) }
    }
}

/** Sidebar de escritorio: debates arriba y debajo cada persona desplegable con sus sesiones. */
@Composable
fun SessionList(
    groups: List<PersonaGroup>,
    expanded: Set<String>,
    selectedSessionId: String?,
    draftPersonaId: String?,
    pendingBySession: Map<String, Int>,
    /** Pliega o despliega las sesiones de la persona. */
    onPersonaTap: (PersonaSummary) -> Unit,
    /** La fila "New session", primera al desplegar: un chat nuevo y vacío con la persona. */
    onNewSession: (PersonaSummary) -> Unit,
    onSelect: (SessionSummary) -> Unit,
    modifier: Modifier = Modifier,
    debates: List<Debate> = emptyList(),
    personas: List<PersonaSummary> = groups.map { it.persona },
    selectedDebateId: String? = null,
    onSelectDebate: (Debate) -> Unit = {},
    onEditPersona: (PersonaSummary) -> Unit = {},
    /** Lo que va encima de todo (las tareas en segundo plano de los agentes). */
    top: @Composable () -> Unit = {},
    /** Sesiones de Potion sin persona en `personas.list` (`kind: "loose"`). */
    looseSessions: List<SessionSummary> = emptyList(),
    /** Actividad en vivo por sesión, para las mascotas del sidebar. */
    activities: Map<String, SessionActivity> = emptyMap(),
) {
    val now = Clock.System.now().toEpochMilliseconds()
    val listState = rememberLazyListState()
    // Los debates van encima de las personas: sin esto, la lista se queda anclada en el primer item visible y
    // un debate nuevo aparece fuera de la vista, por arriba.
    val newestDebate = debates.maxByOrNull { it.createdAt }?.id
    LaunchedEffect(newestDebate) { if (newestDebate != null) listState.animateScrollToItem(0) }
    LazyColumn(modifier, state = listState, contentPadding = PaddingValues(vertical = 4.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        item(key = "top") { top() }
        if (debates.isNotEmpty()) {
            item(key = "debates-header") {
                Text(
                    "Debates · ${debates.size}", style = MaterialTheme.typography.labelMedium, color = Potion.colors.muted,
                    modifier = Modifier.padding(start = 16.dp, top = 4.dp, bottom = 4.dp),
                )
            }
            items(debates, key = { "d:" + it.id }) { d ->
                DebateItem(d, personas, ago(d.updatedAt, now), selected = d.id == selectedDebateId, compact = true) { onSelectDebate(d) }
            }
        }
        if (looseSessions.isNotEmpty()) {
            item(key = "loose-header") {
                Text(
                    "Sessions · ${looseSessions.size}", style = MaterialTheme.typography.labelMedium, color = Potion.colors.muted,
                    modifier = Modifier.padding(start = 16.dp, top = 8.dp, bottom = 4.dp),
                )
            }
            items(looseSessions, key = { "l:" + it.id }) { s ->
                LooseSidebarRow(s, selected = s.id == selectedSessionId, pending = pendingBySession[s.id] ?: 0) { onSelect(s) }
            }
        }
        if (groups.isEmpty() && debates.isEmpty() && looseSessions.isEmpty()) {
            item { EmptyHint("No personas yet. Create one with +.", Modifier.padding(16.dp)) }
        }
        groups.forEachIndexed { i, g ->
            if (i == 0 && debates.isNotEmpty()) {
                item(key = "personas-header") {
                    Text(
                        if (g.persona.role == "coordinador") "Coordinator" else "Personas",
                        style = MaterialTheme.typography.labelMedium, color = Potion.colors.muted,
                        modifier = Modifier.padding(start = 16.dp, top = 12.dp, bottom = 4.dp),
                    )
                }
            }
            if (i == 1 && groups.first().persona.role == "coordinador") {
                item(key = "team") {
                    Text(
                        "Team · ${groups.size - 1}", style = MaterialTheme.typography.labelMedium, color = Potion.colors.muted,
                        modifier = Modifier.padding(start = 16.dp, top = 12.dp, bottom = 4.dp),
                    )
                }
            }
            val open = g.persona.id in expanded
            val headlineActivity = g.sessions.mapNotNull { activities[it.id] }.maxByOrNull { it.headlinePriority }
            item(key = "p:" + g.persona.id) {
                PersonaRow(
                    g, i, open,
                    pending = g.sessions.sumOf { pendingBySession[it.id] ?: 0 },
                    headlineActivity = headlineActivity,
                    onEdit = { onEditPersona(g.persona) },
                    onClick = { onPersonaTap(g.persona) },
                )
            }
            if (open) {
                item(key = "new:" + g.persona.id) {
                    SubRow(
                        { Icon(PotionIcons.Plus, null, Modifier.size(18.dp), tint = Potion.colors.muted) },
                        "New session", null, selected = g.persona.id == draftPersonaId, warn = false,
                    ) { onNewSession(g.persona) }
                }
                items(g.sessions, key = { "s:" + it.id }) { s ->
                    SessionRow(s, g.persona, selected = s.id == selectedSessionId, pending = pendingBySession[s.id] ?: 0, activity = activities[s.id], onClick = { onSelect(s) })
                }
            }
        }
    }
}

@Composable
private fun PersonaRow(
    g: PersonaGroup,
    index: Int,
    open: Boolean,
    pending: Int,
    headlineActivity: SessionActivity?,
    onEdit: () -> Unit,
    onClick: () -> Unit,
) {
    val c = Potion.colors
    val look = PersonaLooks.of(g.persona)
    val turn by animateFloatAsState(if (open) 0f else -90f)
    val latest = g.sessions.firstOrNull()
    val mascotState = headlineActivity?.toMascotState() ?: g.headline.toMascot()
    ListRow(
        onClick, Modifier.padding(horizontal = 8.dp).testTag("persona_row-$index"),
        leading = { PersonaMascot(look, mascotState, 36.dp, Modifier.testTag("mascot_${g.persona.id}"), primary = look.primary) },
        trailing = {
            IconAction(PotionIcons.Edit, "Edit ${g.persona.name}", onEdit, size = 28.dp)
            Icon(PotionIcons.ChevronDown, null, Modifier.size(14.dp).rotate(turn), tint = c.muted)
        },
        onClickLabel = if (open) "Hide ${g.persona.name}'s sessions" else "Show ${g.persona.name}'s sessions",
        contentPadding = PaddingValues(start = 8.dp, end = 4.dp, top = 8.dp, bottom = 8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(g.persona.name, style = MaterialTheme.typography.titleSmall, maxLines = 1)
            Text(
                "${roleLabel(g.persona.role)} · ${modelLabel(g.persona.model)}", style = MaterialTheme.typography.bodySmall, color = c.muted,
                maxLines = 1, overflow = TextOverflow.Ellipsis,
            )
        }
        val queued = pending == 0 && latest?.state == SessionState.Queued
        Text(
            when {
                pending > 0 -> "Waiting for permission"
                queued -> "Queued · $QUEUED_HINT"
                latest != null -> sessionLabel(latest)
                else -> "No sessions yet"
            },
            style = MaterialTheme.typography.bodySmall,
            color = if (pending > 0 || queued) c.warn else c.muted,
            maxLines = 1, overflow = TextOverflow.Ellipsis,
        )
    }
}

internal fun sessionRowSubtitle(s: SessionSummary, pending: Int): String = when {
    pending > 0 -> "Waiting for permission ($pending)"
    s.state == SessionState.Queued -> "Queued · $QUEUED_HINT"
    else -> s.state.label() + if (s.parentSessionId != null) " · started by the coordinator" else ""
}

@Composable
private fun SessionRow(
    s: SessionSummary,
    persona: PersonaSummary,
    selected: Boolean,
    pending: Int,
    activity: SessionActivity?,
    onClick: () -> Unit,
) {
    val look = PersonaLooks.of(persona)
    val mascotState = activity?.listMascot() ?: s.state.listMascot()
    SubRow(
        { PersonaMascot(look, mascotState, 18.dp, Modifier.testTag("mascot_${persona.id}")) },
        sessionLabel(s),
        sessionRowSubtitle(s, pending),
        selected, warn = pending > 0 || s.state == SessionState.Queued,
        modifier = Modifier.testTag("session_row_${s.id}"),
        onClick = onClick,
    )
}

@Composable
private fun LooseSidebarRow(s: SessionSummary, selected: Boolean, pending: Int, onClick: () -> Unit) {
    ListRow(
        sessionLabel(s), onClick, Modifier.padding(horizontal = 8.dp),
        subtitle = if (pending > 0) "Waiting for permission ($pending)" else looseRowPreview(s),
        subtitleColor = if (pending > 0 || s.state == SessionState.Queued) Potion.colors.warn else Potion.colors.muted,
        leading = { LooseRuntimeBadge(s.effectiveRuntime) },
        selected = selected,
    )
}

/** Fila bajo una persona: una sesión o "New session". */
@Composable
private fun SubRow(
    leading: @Composable () -> Unit,
    title: String,
    subtitle: String?,
    selected: Boolean,
    warn: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    ListRow(
        title, onClick, modifier.padding(horizontal = 8.dp),
        subtitle = subtitle, subtitleColor = if (warn) Potion.colors.warn else Potion.colors.muted,
        leading = leading, selected = selected, indent = 20.dp,
    )
}
