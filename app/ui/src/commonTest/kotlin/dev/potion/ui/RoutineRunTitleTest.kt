package dev.potion.ui

import dev.potion.shared.protocol.RoutineRun
import dev.potion.shared.protocol.RoutineRunStatus
import dev.potion.shared.protocol.RoutineSchedule
import dev.potion.shared.protocol.RoutineTrigger
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.routines.nextRunLabel
import dev.potion.ui.routines.runTitle
import dev.potion.ui.routines.scheduleLabel
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse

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

    @Test
    fun weekly_schedule_uses_weekday_names_with_sunday_as_zero() {
        val expected = listOf("Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat")
        expected.forEachIndexed { day, name ->
            assertEquals("weekly $name 09:05", scheduleLabel(RoutineSchedule.Weekly(day, 9, 5)))
        }
        assertEquals("weekly Fri 17:30", scheduleLabel(RoutineSchedule.Weekly(5, 17, 30)))
        assertEquals("daily 08:00", scheduleLabel(RoutineSchedule.Daily(8, 0)))
        assertEquals("interval 30m", scheduleLabel(RoutineSchedule.Interval(30)))
    }

    @Test
    fun next_run_never_shows_raw_timestamp() {
        val now = 1_796_000_000_000L
        val target = now + 2 * 3_600_000L + 15 * 60_000L
        val label = nextRunLabel(target, now)
        assertEquals("next in 2 h 15 min", label)
        assertFalse(label.contains(target.toString()))
        assertEquals("next —", nextRunLabel(null, now))
        assertEquals("next soon", nextRunLabel(now - 1_000L, now))
        assertEquals("next in 3 d", nextRunLabel(now + 3 * 86_400_000L, now))
    }
}
