package dev.potion.ui.chat

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.potion.shared.data.PermissionRepository
import dev.potion.shared.data.SessionRepository
import dev.potion.shared.data.TranscriptRepository
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.transcript.Transcript
import dev.potion.ui.components.LocalActions
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.toMascot

/** Lo que el chat necesita del hub. */
class ChatDeps(val sessions: SessionRepository, val transcripts: TranscriptRepository, val permissions: PermissionRepository)

@Composable
fun ChatScreen(
    session: SessionSummary,
    persona: PersonaSummary?,
    siblings: List<SessionSummary>,
    deps: ChatDeps,
    connected: Boolean,
    onSelectSession: (String) -> Unit,
    onNewSession: () -> Unit,
    onBack: (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    val actions = LocalActions.current
    val transcript by produceState(Transcript.Empty, session.id) {
        deps.transcripts.open(session.id).collect { value = it }
    }
    val pending by deps.permissions.pending.collectAsState()
    val mine = pending.filter { it.sessionId == session.id }
    val look = PersonaLooks.of(persona)
    val list = rememberLazyListState()
    val count = transcript.items.size + mine.size
    LaunchedEffect(session.id, count, transcript.items.lastOrNull()) { if (count > 0) list.animateScrollToItem(count) }

    Column(modifier.fillMaxSize()) {
        ChatHeader(session, persona, siblings, onSelectSession, onNewSession, onBack)
        Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
            LazyColumn(
                state = list,
                modifier = Modifier.widthIn(max = 760.dp).fillMaxSize(),
                contentPadding = PaddingValues(horizontal = 20.dp, vertical = 16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (transcript.items.isEmpty() && mine.isEmpty()) {
                    item { Text("Todavía no hay mensajes en esta sesión.", style = MaterialTheme.typography.bodySmall) }
                }
                items(transcript.items, key = { it.key }) { TranscriptRow(it) }
                items(mine, key = { "p:" + it.requestId }) { req ->
                    PermissionCard(req, personaName = persona?.name, onRespond = { decision, remember ->
                        actions.run { deps.permissions.respond(req.requestId, decision, remember) }
                    })
                }
                if (session.state.isBusy) {
                    item(key = "working") { Mascot(look.shape, look.color, session.state.toMascot(), 28.dp) }
                }
            }
        }
        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Composer(
                agentName = persona?.name ?: "El agente",
                busy = session.state.isBusy,
                // Una sesión detenida (o con error) se reanuda al escribirle: el hub la retoma con su runtime.
                enabled = connected && session.state != SessionState.Queued,
                placeholder = when {
                    !connected -> "Sin conexión con el hub"
                    session.state == SessionState.Queued -> "En cola: arrancará cuando haya hueco"
                    !session.state.isLive -> "Escribe para retomar la sesión…"
                    session.state.isBusy -> "Escribe para redirigir a ${persona?.name ?: "la persona"}…"
                    else -> "Escribe a ${persona?.name ?: "la persona"}…"
                },
                onSend = { text, mode -> actions.run { deps.sessions.send(session.id, text, mode) } },
                onInterrupt = { actions.run { deps.sessions.interrupt(session.id) } },
                modifier = Modifier.widthIn(max = 720.dp),
            )
            ComposerFooter(persona?.model ?: "", transcript.contextTokens, Modifier.widthIn(max = 720.dp))
        }
    }
}
