package dev.potion.ui

import dev.potion.shared.protocol.RoutineRun
import dev.potion.shared.protocol.RoutineRunStatus
import dev.potion.shared.protocol.RoutineTrigger
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.routines.runTitle
import kotlin.test.Test
import kotlin.test.assertEquals

/** The routine history shows the session's title, never its raw id. */
class RoutineRunTitleTest {
    private fun run(sessionId: String?) =
        RoutineRun(id = "r1", routineId = "daily", sessionId = sessionId, trigger = RoutineTrigger.Schedule, status = RoutineRunStatus.Success, startedAt = 0)

    private val session = SessionSummary(
        id = "3f9c2a10-aaaa-bbbb-cccc-1234567890ab",
        personaId = "kai",
        projectDir = "/p",
        title = "Kai · Daily audit",
        state = SessionState.Idle,
        createdAt = 0,
        updatedAt = 0,
    )

    @Test
    fun uses_the_session_title_without_the_persona_prefix() {
        assertEquals("Daily audit", runTitle(run(session.id), listOf(session)))
    }

    @Test
    fun without_a_known_session_it_says_run_and_never_the_id() {
        assertEquals("Run", runTitle(run("unknown-session-id"), listOf(session)))
        assertEquals("Run", runTitle(run(null), emptyList()))
    }
}
