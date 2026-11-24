package dev.potion.ui.chat

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.mascot.MascotCue
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.expression
import dev.potion.ui.persona.label
import dev.potion.ui.persona.sessionTransitionCue
import dev.potion.ui.persona.toMascot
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
    trailing: @Composable () -> Unit = {},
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
    Column {
        Row(
            Modifier.fillMaxWidth().height(52.dp).padding(horizontal = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (onBack != null) IconButton(onBack) { Icon(PotionIcons.Back, "Back", Modifier.size(20.dp)) }
            PersonaMascot(
                look, session.state.toMascot(), 28.dp,
                primary = look.primary, expression = session.state.expression(), cue = cue,
                modifier = Modifier.padding(start = if (onBack == null) 8.dp else 0.dp),
            )
            Text(persona?.name ?: session.personaId, style = MaterialTheme.typography.titleSmall)
            Text("/", color = c.muted)
            Box {
                TextButton({ menu = true }, modifier = Modifier.widthIn(max = 320.dp)) {
                    Text(sessionLabel(session), color = c.fg, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                    Icon(PotionIcons.ChevronDown, "Switch session", Modifier.padding(start = 4.dp).size(14.dp), tint = c.muted)
                }
                DropdownMenu(menu, { menu = false }) {
                    Text("${persona?.name ?: "This persona"}'s sessions", style = MaterialTheme.typography.labelSmall, modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp))
                    siblings.forEach { s ->
                        DropdownMenuItem(
                            text = { Text(sessionLabel(s) + if (s.id == session.id) " · current" else "", maxLines = 1, overflow = TextOverflow.Ellipsis) },
                            leadingIcon = { PersonaMascot(look, s.state.toMascot(), 18.dp) },
                            onClick = { menu = false; onSelectSession(s.id) },
                        )
                    }
                    HorizontalDivider()
                    DropdownMenuItem(
                        text = { Text("New session · fresh context") },
                        leadingIcon = { Icon(PotionIcons.Plus, null, Modifier.size(16.dp)) },
                        onClick = { menu = false; onNewSession() },
                    )
                }
            }
            Box(Modifier.weight(1f))
            Text(session.state.label(), style = MaterialTheme.typography.labelSmall, modifier = Modifier.padding(end = 8.dp))
            trailing()
        }
        HorizontalDivider(color = c.border)
    }
}

/** El hub titula las sesiones "Ada · plan fase 2": la persona ya está al lado, así que sobra. */
fun sessionLabel(s: SessionSummary): String = s.title.substringAfter(" · ", s.title).ifBlank { "Session" }
