package dev.potion.ui.chat

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.session.SessionActivity
import dev.potion.ui.components.IconAction
import dev.potion.ui.components.PillSize
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.ComposerMenu
import dev.potion.ui.components.MenuDivider
import dev.potion.ui.components.MenuOption
import dev.potion.ui.components.MenuTitle
import dev.potion.ui.components.ScreenHeader
import dev.potion.ui.components.StatusPill
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.mascot.MascotCue
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.QUEUED_HINT
import dev.potion.ui.persona.expression
import dev.potion.ui.persona.label
import dev.potion.ui.persona.sessionTransitionCue
import dev.potion.ui.persona.toMascot
import dev.potion.ui.persona.toMascotState
import dev.potion.ui.persona.tone
import dev.potion.ui.sessions.LooseRuntimeBadge
import dev.potion.ui.sessions.MachineBadge
import dev.potion.shared.protocol.NodeSummary
import dev.potion.ui.sessions.runtimeDisplayName
import dev.potion.ui.theme.Potion

/** Cabecera del chat: mascota, persona y sesión. El selector de sesión vive aquí (y solo aquí). */
@Composable
fun ChatHeader(
    session: SessionSummary,
    persona: PersonaSummary?,
    siblings: List<SessionSummary>,
    onSelectSession: (String) -> Unit,
    onNewSession: () -> Unit,
    onBack: (() -> Unit)?,
    onStopSession: (() -> Unit)? = null,
    trailing: @Composable () -> Unit = {},
    activity: SessionActivity? = null,
    activities: Map<String, SessionActivity> = emptyMap(),
    nodes: List<NodeSummary> = emptyList(),
) {
    val c = Potion.colors
    val look = PersonaLooks.of(persona)
    var menu by remember { mutableStateOf(false) }
    var prevState by remember(session.id) { mutableStateOf<SessionState?>(null) }
    var cue by remember(session.id) { mutableStateOf<MascotCue?>(null) }
    var nextCueId by remember(session.id) { mutableLongStateOf(1L) }
    LaunchedEffect(session.id, session.state) {
        sessionTransitionCue(prevState, session.state, nextCueId)?.let {
            cue = it
            nextCueId++
        }
        prevState = session.state
    }
    val loose = persona == null && session.isLoose
    val runtimeTitle = runtimeDisplayName(session.effectiveRuntime)
    // Loose sessions: badge + conversation title. The folder is in the composer footer; on a phone there is no room for both.
    val title = persona?.name ?: if (loose) "" else session.personaId
    val forkedTag = if (session.isLoose && session.title.startsWith("Copy of ")) Modifier.testTag("loose_forked_from") else Modifier
    ScreenHeader(
        title, onBack, compact = true,
        leading = {
            if (loose) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    LooseRuntimeBadge(session.effectiveRuntime)
                    MachineBadge(session.nodeId, nodes)
                }
            } else {
                val mascotState = activity?.toMascotState() ?: session.state.toMascot()
                val expr = if (activity != null) null else session.state.expression()
                val mascotTag = persona?.id?.let { Modifier.testTag("mascot_$it") } ?: Modifier
                PersonaMascot(
                    look, mascotState, 28.dp,
                    modifier = mascotTag,
                    primary = look.primary, expression = expr, cue = cue,
                )
            }
        },
        subtitle = {
            Box {
                TextButton({ menu = true }, modifier = Modifier.widthIn(max = 320.dp).then(forkedTag)) {
                    Text(
                        sessionLabel(session), color = c.fg, maxLines = 1, overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    Icon(PotionIcons.ChevronDown, "Switch session", Modifier.padding(start = 4.dp).size(14.dp), tint = c.muted)
                }
                ComposerMenu(menu, { menu = false }, maxHeight = 420.dp) {
                    MenuTitle(if (persona != null) "${persona.name}'s sessions" else "$runtimeTitle sessions")
                    siblings.forEach { s ->
                        MenuOption(
                            sessionLabel(s), selected = s.id == session.id,
                            leading = if (loose) null else { { PersonaMascot(look, activities[s.id]?.toMascotState() ?: s.state.toMascot(), 18.dp) } },
                        ) { menu = false; onSelectSession(s.id) }
                    }
                    MenuDivider()
                    MenuOption("New session", description = "Fresh context", icon = PotionIcons.Plus) { menu = false; onNewSession() }
                }
            }
        },
    ) {
        if (session.state == SessionState.Queued) {
            StatusPill(
                session.state.label(),
                session.state.tone(),
                Modifier.padding(end = 8.dp)
                    .semantics { contentDescription = "Queued · $QUEUED_HINT" }
                    .testTag("session_state_pill"),
                size = PillSize.Small,
            )
        } else {
            // Con tope: un estado largo («Waiting for permission») no puede dejar sin sitio al título de la sesión.
            Text(
                session.state.label(), style = MaterialTheme.typography.labelSmall, maxLines = 1, overflow = TextOverflow.Ellipsis,
                modifier = Modifier.widthIn(max = 72.dp).padding(end = 8.dp).testTag("chat_header_state"),
            )
        }
        if (session.state.isLive && onStopSession != null) {
            IconAction(PotionIcons.Stop, "Stop session", onStopSession, Modifier.testTag("stop_session"))
        }
        trailing()
    }
}

/** El hub titula las sesiones "Ada · plan fase 2": la persona ya está al lado, así que sobra. */
fun sessionLabel(s: SessionSummary): String =
    if (s.isLoose) s.title.removePrefix("${runtimeDisplayName(s.effectiveRuntime)} · ").ifBlank { "Session" }
    else s.title.substringAfter(" · ", s.title).ifBlank { "Session" }
