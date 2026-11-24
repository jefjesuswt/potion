package dev.potion.ui.mascot

import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.DebateEnd
import dev.potion.shared.protocol.DebateStatus
import dev.potion.shared.protocol.DebateTurn
import dev.potion.shared.protocol.SessionState
import dev.potion.ui.persona.debateMascotPose
import dev.potion.ui.persona.expression
import dev.potion.ui.persona.sessionTransitionCue
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class MascotReactionsTest {
    @Test fun expresionesYTransicionesDeSesion() {
        assertEquals(MascotExpression.Surprised, SessionState.WaitingPermission.expression())
        assertEquals(MascotExpression.Focused, SessionState.Running.expression())
        assertEquals(MascotExpression.Angry, SessionState.Error.expression())
        assertNull(SessionState.Idle.expression())

        assertNull(sessionTransitionCue(null, SessionState.Idle, 1))
        assertNull(sessionTransitionCue(SessionState.Idle, SessionState.Idle, 1))
        assertEquals(MascotAction.Celebrate, sessionTransitionCue(SessionState.Running, SessionState.Idle, 1)?.action)
        assertEquals(MascotAction.Angry, sessionTransitionCue(SessionState.Running, SessionState.Error, 2)?.action)
        assertEquals(MascotAction.Jump, sessionTransitionCue(SessionState.Running, SessionState.WaitingPermission, 3)?.action)
        assertEquals(MascotAction.Sigh, sessionTransitionCue(SessionState.Running, SessionState.Stopped, 4)?.action)
    }

    @Test fun debateSeMiranYReaccionanALosTurnos() {
        val running = Debate(
            id = "d", topic = "t", personaIds = listOf("kai", "rex"), maxTurns = 10,
            sessionIds = emptyMap(),
            turns = listOf(
                DebateTurn("kai", 0, "SQLite", passed = false, at = 1),
                DebateTurn("rex", 0, "", passed = true, at = 2),
            ),
            round = 1, speaking = "kai", status = DebateStatus.Running,
            createdAt = 1, updatedAt = 2,
        )
        val kai = debateMascotPose(running, "kai", 0)
        val rex = debateMascotPose(running, "rex", 1)
        assertTrue(kai.look.x > 0f, "Kai (izquierda) mira hacia Rex (derecha)")
        assertTrue(rex.look.x < 0f, "Rex (derecha) mira hacia Kai (izquierda)")
        assertEquals(MascotExpression.Angry, kai.expression, "en ronda > 0 quien habla debate con energía")
        assertEquals(MascotExpression.Sleepy, rex.expression, "quien pasó en su último turno muestra sueño")
        assertEquals(MascotAction.Sigh, rex.cue?.action)

        val closedOk = running.copy(status = DebateStatus.Closed, speaking = null, endedBy = DebateEnd.OthersPassed)
        assertEquals(MascotExpression.Happy, debateMascotPose(closedOk, "kai", 0).expression)
        assertEquals(MascotAction.Celebrate, debateMascotPose(closedOk, "kai", 0).cue?.action)

        val closedErr = running.copy(status = DebateStatus.Closed, speaking = null, endedBy = DebateEnd.Error)
        assertEquals(MascotExpression.Dizzy, debateMascotPose(closedErr, "rex", 1).expression)
        assertEquals(MascotAction.Faint, debateMascotPose(closedErr, "rex", 1).cue?.action)
    }
}
