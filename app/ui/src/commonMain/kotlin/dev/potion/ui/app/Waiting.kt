package dev.potion.ui.app

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import dev.potion.shared.PotionGraph
import dev.potion.shared.data.QuestionRepository
import dev.potion.shared.protocol.PermissionRequest
import dev.potion.shared.protocol.QuestionSetStatus
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.session.ActivityTracker
import dev.potion.shared.session.SessionActivity
import dev.potion.ui.components.ActionRunner
import dev.potion.ui.components.LocalActions
import dev.potion.ui.mascot.LocalMascotClock
import dev.potion.ui.mascot.LocalMascotReducedMotion
import dev.potion.ui.mascot.rememberMascotClock
import dev.potion.ui.mascot.rememberSystemReducedMotion
import dev.potion.ui.playful.LocalReactions
import dev.potion.ui.playful.Reactions
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.StateFlow
import kotlin.time.Clock

/** Provee acciones, reacciones, un solo reloj por ventana y «Reduce motion» (ajuste de la app o escala 0 del sistema). */
@Composable
internal fun ProvideAppLocals(graph: PotionGraph, actions: ActionRunner, reactions: Reactions, content: @Composable () -> Unit) {
    val clock = rememberMascotClock()
    val appReduced by graph.reduceMotion.collectAsState()
    val systemReduced = rememberSystemReducedMotion()
    CompositionLocalProvider(
        LocalActions provides actions,
        LocalReactions provides reactions,
        LocalMascotClock provides clock,
        LocalMascotReducedMotion provides (appReduced || systemReduced),
        content = content,
    )
}

/** Lo que espera al usuario por sesión: permisos y preguntas pendientes (docs/features/clarify.md). */
@Composable
fun rememberWaitingBySession(permissions: List<PermissionRequest>, questions: QuestionRepository): Map<String, Int> {
    val sets by questions.sets.collectAsState()
    val asked = sets.filter { it.status == QuestionSetStatus.Pending }.map { it.sessionId }
    return (permissions.map { it.sessionId } + asked).groupingBy { it }.eachCount()
}

/**
 * Actividad actual de cada sesión. Programa un único [delay] exacto solo cuando alguna sesión está en
 * la ventana temporal de `Writing` (1,5 s) o `Done` (2,2 s); fuera de ellas no corre ningún temporizador.
 */
@Composable
fun rememberSessionActivities(
    sessions: List<SessionSummary>,
    trackers: Map<String, ActivityTracker>,
    waitingBySession: Map<String, Int>,
): Map<String, SessionActivity> {
    var tick by remember { mutableIntStateOf(0) }
    val now = Clock.System.now().toEpochMilliseconds()
    val result = remember(sessions, trackers, waitingBySession, tick) {
        sessions.associate { s ->
            val tracker = trackers[s.id] ?: ActivityTracker()
            s.id to tracker.resolve(s.state, (waitingBySession[s.id] ?: 0) > 0, now)
        }
    }
    val nextExpiry = remember(sessions, trackers, tick) {
        sessions.mapNotNull { s -> trackers[s.id]?.nextTransitionMs(s.state, now) }.minOrNull()
    }
    LaunchedEffect(nextExpiry) {
        if (nextExpiry != null) {
            val wait = (nextExpiry - Clock.System.now().toEpochMilliseconds()).coerceAtLeast(1L)
            delay(wait)
            tick++
        }
    }
    return result
}

@Composable
fun rememberSessionActivities(
    sessions: List<SessionSummary>,
    trackers: StateFlow<Map<String, ActivityTracker>>,
    waitingBySession: Map<String, Int>,
): Map<String, SessionActivity> {
    val map by trackers.collectAsState()
    return rememberSessionActivities(sessions, map, waitingBySession)
}
