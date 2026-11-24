package dev.potion.ui.persona

import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.DebateEnd
import dev.potion.shared.protocol.DebateStatus
import dev.potion.shared.protocol.SessionState
import dev.potion.ui.mascot.MascotAction
import dev.potion.ui.mascot.MascotCue
import dev.potion.ui.mascot.MascotExpression
import dev.potion.ui.mascot.MascotLook

/** Expresión de la mascota según el estado de su sesión (null = la del estado). */
fun SessionState.expression(): MascotExpression? = when (this) {
    SessionState.WaitingPermission -> MascotExpression.Surprised
    SessionState.Running -> MascotExpression.Focused
    SessionState.Error -> MascotExpression.Angry
    else -> null
}

/** Acción puntual al cambiar el estado de una sesión: celebrar al acabar, enfadarse al fallar, saltar al pedir permiso. */
fun sessionTransitionCue(previous: SessionState?, current: SessionState, cueId: Long): MascotCue? {
    if (previous == null || previous == current) return null
    val action = when {
        (previous == SessionState.Running || previous == SessionState.Starting) && current == SessionState.Idle -> MascotAction.Celebrate
        current == SessionState.Error -> MascotAction.Angry
        current == SessionState.WaitingPermission -> MascotAction.Jump
        previous == SessionState.Running && current == SessionState.Stopped -> MascotAction.Sigh
        else -> return null
    }
    return MascotCue(action, cueId)
}

/** Cómo se comporta una mascota en el escenario del debate: cara, hacia dónde mira y reacción al último turno. */
data class DebateMascotPose(
    val expression: MascotExpression?,
    val look: MascotLook,
    val cue: MascotCue?,
)

/**
 * Calcula la pose de cada participante en el escenario del debate:
 * - se miran hacia quien habla (o hacia el resto si les toca hablar);
 * - quien pasa pone cara de sueño y suspira; quien escucha se muestra escéptico;
 * - al cerrar por consenso o coordinador, celebran; si hubo error, se marean.
 */
fun debateMascotPose(debate: Debate, personaId: String, index: Int): DebateMascotPose {
    val count = debate.personaIds.size.coerceAtLeast(1)
    val speakerIndex = debate.speaking?.let { debate.personaIds.indexOf(it) }?.takeIf { it >= 0 }
    val targetIndex = when {
        speakerIndex != null && speakerIndex != index -> speakerIndex
        index < count - 1 -> index + 1
        index > 0 -> index - 1
        else -> index
    }
    val toward = when {
        targetIndex > index -> 1
        targetIndex < index -> -1
        else -> 0
    }
    val look = MascotLook(x = toward * 0.85f, y = 0.05f)
    val lastOwn = debate.turns.lastOrNull { it.personaId == personaId }
    val lastTurn = debate.turns.lastOrNull()
    val running = debate.status == DebateStatus.Running

    val expression = if (running) {
        when {
            lastTurn?.isHuman == true -> if (debate.speaking == personaId) MascotExpression.Focused else MascotExpression.Surprised
            debate.speaking == personaId -> if (debate.round > 0) MascotExpression.Angry else MascotExpression.Focused
            lastOwn?.passed == true -> MascotExpression.Sleepy
            debate.turns.isNotEmpty() -> MascotExpression.Skeptical
            else -> MascotExpression.Neutral
        }
    } else {
        when (debate.endedBy) {
            DebateEnd.Error -> MascotExpression.Dizzy
            DebateEnd.OthersPassed, DebateEnd.AllPassed, DebateEnd.Coordinator -> MascotExpression.Happy
            else -> MascotExpression.Neutral
        }
    }

    val cueId = debate.turns.size.toLong() * 10L + if (running) 1L else 2L
    val cue = when {
        !running && debate.endedBy == DebateEnd.Error -> MascotCue(MascotAction.Faint, cueId, toward = if (toward == 0) 1 else toward)
        !running && debate.endedBy in setOf(DebateEnd.OthersPassed, DebateEnd.AllPassed, DebateEnd.Coordinator) -> MascotCue(MascotAction.Celebrate, cueId, toward = if (toward == 0) 1 else toward)
        running && lastTurn != null -> {
            val dir = if (toward == 0) 1 else toward
            when {
                lastTurn.isHuman -> MascotCue(MascotAction.Nod, cueId, toward = dir)
                lastTurn.personaId == personaId && lastTurn.passed -> MascotCue(MascotAction.Sigh, cueId, toward = dir)
                lastTurn.personaId == personaId -> MascotCue(if (lastTurn.round > 0) MascotAction.Angry else MascotAction.Nod, cueId, toward = dir)
                !lastTurn.passed -> MascotCue(MascotAction.ShakeHead, cueId, toward = dir)
                else -> null
            }
        }
        else -> null
    }
    return DebateMascotPose(expression, look, cue)
}
