package dev.potion.ui.sessions

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.app.NewMenu
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.board.ago
import dev.potion.ui.chat.sessionLabel
import dev.potion.ui.components.CircleButton
import dev.potion.shared.protocol.Debate
import dev.potion.ui.debate.DebateItem
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.label
import dev.potion.ui.persona.listMascot
import dev.potion.ui.theme.Potion
import kotlin.time.Clock
import androidx.compose.foundation.layout.fillMaxSize

/**
 * Portada del móvil (como Grok Bot): tú (abre Settings), la lupa que se alarga y "+" (persona o debate) arriba; las personas en grande, en fila;
 * lo que te espera ([attention]: Board, permisos) y debajo debates y sesiones, los más recientes primero.
 */
@Composable
fun MobileHome(
    groups: List<PersonaGroup>,
    personas: List<PersonaSummary>,
    search: String,
    onSearch: (String) -> Unit,
    pendingBySession: Map<String, Int>,
    /** Lo que te espera, en píldoras bajo las personas. */
    attention: @Composable () -> Unit,
    /** Botón flotante abajo a la derecha (el Board). */
    fab: @Composable () -> Unit,
    /** Comandos que los agentes tienen en segundo plano (docs/decisions/0032). */
    tasks: @Composable () -> Unit = {},
    /** El botón de arriba a la izquierda: tú, es decir, Settings. */
    onSettings: () -> Unit,
    /** Galería de artefactos (docs/features/browser.md). */
    onArtifacts: () -> Unit,
    /** Un chat nuevo con la persona (tocar su mascota). */
    onNewChat: (PersonaSummary) -> Unit,
    /** "+": crear una persona. */
    onNewPersona: () -> Unit,
    /** "+": abrir un debate en grupo. */
    onNewDebate: () -> Unit,
    /** Los debates, arriba de las sesiones. */
    debates: List<Debate>,
    onOpenDebate: (Debate) -> Unit,
    /** Mantener pulsada una mascota: editar la persona. */
    onEditPersona: (PersonaSummary) -> Unit,
    onSelect: (SessionSummary) -> Unit,
    modifier: Modifier = Modifier,
) {
    var searching by remember { mutableStateOf(search.isNotEmpty()) }
    val byId = groups.associate { it.persona.id to it.persona }
    val sessions = groups.flatMap { it.sessions }.sortedByDescending { it.updatedAt }
    val now = Clock.System.now().toEpochMilliseconds()
    Box(modifier) {
    Column(Modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            CircleButton(PotionIcons.User, "Settings", onSettings)
            Box(Modifier.width(10.dp))
            ExpandingSearch(searching, search, onSearch, { searching = it; if (!it) onSearch("") }, Modifier.weight(1f))
            Box(Modifier.width(10.dp))
            if (!searching) {
                CircleButton(PotionIcons.File, "Artifacts", onArtifacts)
                Box(Modifier.width(10.dp))
            }
            Box {
                var plusOpen by remember { mutableStateOf(false) }
                CircleButton(PotionIcons.Plus, "New", { plusOpen = true })
                NewMenu(plusOpen, personas.size >= 2, { plusOpen = false }, onNewPersona, onNewDebate)
            }
        }
        // Margen abajo para que el botón flotante no tape la última sesión.
        LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(bottom = 96.dp)) {
            item(key = "personas") {
                LazyRow(contentPadding = PaddingValues(horizontal = 12.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    items(groups, key = { it.persona.id }) { g -> PersonaBubble(g, { onNewChat(g.persona) }, { onEditPersona(g.persona) }) }
                }
            }
            item(key = "attention") { Box(Modifier.padding(start = 16.dp, end = 16.dp, bottom = 8.dp)) { attention() } }
            item(key = "tasks") { tasks() }
            if (groups.isEmpty() && debates.isEmpty()) item { Text("No personas yet. Create one with +.", style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(16.dp)) }
            items(debates, key = { "d:" + it.id }) { d -> DebateItem(d, personas, ago(d.updatedAt, now)) { onOpenDebate(d) } }
            items(sessions, key = { it.id }) { s ->
                val persona = byId[s.personaId] ?: return@items
                SessionItem(s, persona, pendingBySession[s.id] ?: 0, ago(s.updatedAt, now)) { onSelect(s) }
            }
        }
    }
        Box(Modifier.align(Alignment.BottomEnd).padding(end = 20.dp, bottom = 24.dp)) { fab() }
    }
}

/** La lupa se alarga hasta ser la barra de búsqueda (y vuelve a encogerse al cerrarla). */
@Composable
private fun ExpandingSearch(open: Boolean, query: String, onQuery: (String) -> Unit, onOpen: (Boolean) -> Unit, modifier: Modifier) {
    val c = Potion.colors
    val focus = remember { FocusRequester() }
    BoxWithConstraints(modifier, contentAlignment = Alignment.CenterEnd) {
        val width by animateDpAsState(if (open) maxWidth else 44.dp, tween(260))
        Row(
            Modifier.width(width).height(44.dp).clip(CircleShape).background(c.surface2)
                .then(if (open) Modifier else Modifier.clickable(role = Role.Button, onClickLabel = "Search") { onOpen(true) }),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.size(44.dp), contentAlignment = Alignment.Center) { Icon(PotionIcons.Search, "Search", Modifier.size(20.dp), tint = c.fg) }
            if (width > 120.dp) {
                BasicTextField(
                    query, onQuery, singleLine = true, textStyle = MaterialTheme.typography.bodyLarge.copy(color = c.fg), cursorBrush = SolidColor(c.fg),
                    modifier = Modifier.weight(1f).focusRequester(focus).semantics { contentDescription = "Search personas and sessions" },
                    decorationBox = { inner -> Box { if (query.isEmpty()) Text("Search", style = MaterialTheme.typography.bodyLarge, color = c.muted); inner() } },
                )
                Box(Modifier.size(44.dp).clickable(role = Role.Button, onClickLabel = "Close search") { onOpen(false) }, contentAlignment = Alignment.Center) {
                    Icon(PotionIcons.Close, "Close search", Modifier.size(18.dp), tint = c.muted)
                }
                LaunchedEffect(Unit) { focus.requestFocus() }
            }
        }
    }
}

/** Persona en la fila de arriba: mascota grande (con el estado de su sesión más urgente) y el nombre. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun PersonaBubble(g: PersonaGroup, onClick: () -> Unit, onLongClick: () -> Unit) {
    val look = PersonaLooks.of(g.persona)
    Column(
        Modifier.width(92.dp).clip(MaterialTheme.shapes.medium).combinedClickable(role = Role.Button, onClickLabel = "New chat with ${g.persona.name}", onLongClickLabel = "Edit ${g.persona.name}", onLongClick = onLongClick, onClick = onClick).padding(vertical = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        // Arriba todas duermen; lo que hacen se ve en la lista de abajo.
        PersonaMascot(look, MascotState.Sleeping, 72.dp, primary = look.primary)
        Text(g.persona.name, style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted, maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 6.dp))
    }
}

@Composable
private fun SessionItem(s: SessionSummary, persona: PersonaSummary, pending: Int, time: String, onClick: () -> Unit) {
    val c = Potion.colors
    val look = PersonaLooks.of(persona)
    Row(
        Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        PersonaMascot(look, s.state.listMascot(), 44.dp)
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(sessionLabel(s), style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                Text(time, style = MaterialTheme.typography.bodySmall, color = c.muted, modifier = Modifier.padding(start = 8.dp))
            }
            Text(
                if (pending > 0) "${persona.name} · Waiting for permission" else rowPreview(s, persona),
                style = MaterialTheme.typography.bodyMedium, color = if (pending > 0) c.warn else c.muted,
                maxLines = 1, overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

/** Debajo del título, como en un chat de mensajería: el comienzo del último mensaje; sin mensajes, el estado. */
internal fun rowPreview(s: SessionSummary, persona: PersonaSummary): String =
    s.preview?.replace(Regex("\\s+"), " ")?.trim()?.takeIf { it.isNotEmpty() } ?: "${persona.name} · ${s.state.label()}"
