package dev.potion.ui.crew

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import dev.potion.shared.data.CrewRepository
import dev.potion.shared.protocol.SessionCrew
import dev.potion.ui.persona.PersonaLook
import kotlinx.coroutines.flow.flowOf

/** El plan y los subagentes de [sessionId]: los pide al abrir la sesión (y al reconectar) y sigue el aviso `session.crew`. */
@Composable
fun rememberSessionCrew(repo: CrewRepository?, sessionId: String, connected: Boolean): SessionCrew? {
    LaunchedEffect(repo, sessionId, connected) {
        if (repo != null && connected) runCatching { repo.refresh(sessionId) }
    }
    val flow = remember(repo, sessionId) { repo?.of(sessionId) ?: flowOf(null) }
    val crew by flow.collectAsState(null)
    return crew
}

/** La barra encima del compositor y, al tocarla, la hoja con el detalle. Sin plan ni subagentes no pinta nada. */
@Composable
fun CrewBandHost(crew: SessionCrew?, look: PersonaLook, modifier: Modifier = Modifier) {
    var open by rememberSaveable(crew?.sessionId) { mutableStateOf(false) }
    if (crew != null && crew.showsBand()) CrewBand(crew, onOpen = { open = true }, modifier)
    if (open) CrewSheet(crew, onDismiss = { open = false }, look = look)
}
