package dev.potion.ui

import dev.potion.shared.protocol.Routine
import dev.potion.shared.protocol.RoutineAccess
import dev.potion.shared.protocol.RoutineRunStatus
import dev.potion.shared.protocol.RoutineSchedule
import dev.potion.ui.routines.CardState
import dev.potion.ui.routines.LocalStamp
import dev.potion.ui.routines.ScheduleKind
import dev.potion.ui.routines.cardState
import dev.potion.ui.routines.cronOf
import dev.potion.ui.routines.describeSchedule
import dev.potion.ui.routines.fieldsOf
import dev.potion.ui.routines.lastRunLine
import dev.potion.ui.routines.newRoutineDraft
import dev.potion.ui.routines.nextRunLabel
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Textos de la tarjeta de rutinas (docs/features/rutinas.md), con un reloj fijo en UTC. */
class RoutineTextTest {
    private val utc: (Long) -> LocalStamp = { ms ->
        val day = (ms).floorDiv(86_400_000L)
        val rem = (ms).mod(86_400_000L) / 60_000
        // Civil date from days since epoch (Howard Hinnant).
        val z = day + 719_468
        val era = (z).floorDiv(146_097L)
        val doe = z - era * 146_097
        val yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365
        val doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
        val mp = (5 * doy + 2) / 153
        val d = (doy - (153 * mp + 2) / 5 + 1).toInt()
        val m = (if (mp < 10) mp + 3 else mp - 9).toInt()
        val y = (yoe + era * 400 + if (m <= 2) 1 else 0).toInt()
        LocalStamp(y, m, d, (rem / 60).toInt(), (rem % 60).toInt(), (day + 4).mod(7L).toInt(), day)
    }

    // Miércoles 2 de diciembre de 2026, 10:00 UTC.
    private val now = 1_796_205_600_000L

    private fun routine(schedule: RoutineSchedule = RoutineSchedule.Daily(9, 0)) = Routine(
        id = "r", name = "R", personaId = "kai", prompt = "p", schedule = schedule, enabled = true, createdAt = 0, updatedAt = 0,
    )

    @Test fun describe_schedule_in_plain_words() {
        assertEquals("Every day at 09:00", describeSchedule(RoutineSchedule.Daily(9, 0)))
        assertEquals("Every Friday at 17:30", describeSchedule(RoutineSchedule.Weekly(5, 17, 30)))
        assertEquals("Every Sunday at 08:05", describeSchedule(RoutineSchedule.Weekly(0, 8, 5)))
        assertEquals("Every 2 hours", describeSchedule(RoutineSchedule.Interval(120)))
        assertEquals("Every hour", describeSchedule(RoutineSchedule.Interval(60)))
        assertEquals("Every 45 minutes", describeSchedule(RoutineSchedule.Interval(45)))
        assertEquals("Weekdays at 09:00", describeSchedule(RoutineSchedule.Cron("0 9 * * 1-5")))
        assertEquals("Weekends at 10:30", describeSchedule(RoutineSchedule.Cron("30 10 * * 0,6")))
        assertEquals("Every 15 minutes", describeSchedule(RoutineSchedule.Cron("*/15 * * * *")))
        assertEquals("Every 3 hours", describeSchedule(RoutineSchedule.Cron("0 */3 * * *")))
        assertEquals("Custom schedule", describeSchedule(RoutineSchedule.Cron("0 9 1 * *")))
        assertEquals("Once on Dec 4 at 10:00", describeSchedule(RoutineSchedule.Once(now + 2 * 86_400_000L), utc))
    }

    @Test fun cron_shown_under_the_description() {
        assertEquals("0 9 * * *", cronOf(RoutineSchedule.Daily(9, 0)))
        assertEquals("30 17 * * 5", cronOf(RoutineSchedule.Weekly(5, 17, 30)))
        assertEquals("0 9 * * 1-5", cronOf(RoutineSchedule.Cron(" 0 9 * * 1-5 ")))
        assertNull(cronOf(RoutineSchedule.Interval(60)))
        assertNull(cronOf(RoutineSchedule.Once(now)))
    }

    @Test fun next_run_reads_like_a_person_would_say_it() {
        assertEquals("No next run", nextRunLabel(null, now, utc))
        assertEquals("Next in 2 h", nextRunLabel(now + 2 * 3_600_000L, now, utc))
        assertEquals("Next tomorrow at 09:00", nextRunLabel(now + 23 * 3_600_000L, now, utc))
        assertEquals("Next Sat at 09:00", nextRunLabel(now + 3 * 86_400_000L - 3_600_000L, now, utc))
        assertEquals("Next run soon", nextRunLabel(now - 60_000L, now, utc))
        assertEquals("Overdue since 09:00", nextRunLabel(now - 3_600_000L, now, utc))
    }

    @Test fun pill_only_when_something_is_worth_saying() {
        val active = routine().copy(nextRunAt = now + 3_600_000L)
        assertNull(cardState(active, now))
        assertEquals(CardState.Paused, cardState(active.copy(enabled = false), now))
        assertEquals(CardState.Running, cardState(active.copy(lastStatus = RoutineRunStatus.Running), now))
        assertEquals(CardState.Failing, cardState(active.copy(failureStreak = 2), now))
        assertEquals(CardState.Overdue, cardState(active.copy(nextRunAt = now - 20 * 60_000L), now))
        val once = routine(RoutineSchedule.Once(now - 1)).copy(lastRunAt = now - 1, nextRunAt = null)
        assertEquals(CardState.Done, cardState(once, now))
    }

    @Test fun last_run_line_says_when_how_long_and_what() {
        assertEquals("Never run yet", lastRunLine(routine(), now))
        val ran = routine().copy(lastRunAt = now - 2 * 3_600_000L, lastDurationMs = 42_000, lastSummary = "2 minor bumps, nothing risky\nmore")
        assertEquals("Last run 2 h ago · 42 s · \"2 minor bumps, nothing risky\"", lastRunLine(ran, now))
    }

    @Test fun the_form_validates_and_keeps_access() {
        val f = fieldsOf(newRoutineDraft("kai"))
        assertEquals(ScheduleKind.Cron, f.kind)
        assertTrue(f.build().exceptionOrNull()!!.message!!.contains("name"))
        val filled = f.copy(name = " Repo ", prompt = "git status").withCommand("git status").withCommand("git status").withCommand(" ls ")
        val draft = filled.build().getOrThrow()
        assertEquals("Repo", draft.name)
        assertEquals(RoutineAccess(commands = listOf("git status", "ls")), draft.access)
        assertEquals(true, draft.enabled)
        assertEquals(listOf("ls"), filled.withoutCommand(0).access.commands)
        assertTrue(filled.copy(kind = ScheduleKind.Daily, hour = "25").build().exceptionOrNull()!!.message!!.contains("hour"))
        assertTrue(filled.copy(kind = ScheduleKind.Once, once = "mañana").build().exceptionOrNull()!!.message!!.contains("YYYY"))
    }
}
