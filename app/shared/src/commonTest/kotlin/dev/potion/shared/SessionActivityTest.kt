package dev.potion.shared

import dev.potion.shared.protocol.SessionEvent
import dev.potion.shared.protocol.SessionEvent.TurnEnd.Outcome
import dev.potion.shared.protocol.SessionEvent.UserMessage.Mode
import dev.potion.shared.protocol.SessionEventEnvelope
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.Usage
import dev.potion.shared.session.ActivityTracker
import dev.potion.shared.session.DONE_WINDOW_MS
import dev.potion.shared.session.SessionActivity
import dev.potion.shared.session.WRITING_WINDOW_MS
import dev.potion.shared.session.WorkKind
import dev.potion.shared.session.sessionActivity
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** Espejo de `gpui/src/state/session_activity_test.rs`. */
class SessionActivityTest {
    private val zeroUsage = Usage(0, 0, 0, 0)

    private fun env(seq: Long, ts: Long, event: SessionEvent) =
        SessionEventEnvelope(seq = seq, sessionId = "s1", ts = ts, event = event)

    private fun userMsg(seq: Long, ts: Long) =
        env(seq, ts, SessionEvent.UserMessage("hi", Mode.Steer))

    private fun delta(seq: Long, ts: Long, text: String) =
        env(seq, ts, SessionEvent.TextDelta("m1", text))

    private fun textFinal(seq: Long, ts: Long, text: String) =
        env(seq, ts, SessionEvent.Text("m1", text))

    private fun toolUse(seq: Long, ts: Long, id: String, name: String) =
        env(seq, ts, SessionEvent.ToolUse(id, name, name))

    private fun toolResult(seq: Long, ts: Long, id: String) =
        env(seq, ts, SessionEvent.ToolResult(id, isError = false, summary = "ok"))

    private fun turnEnd(seq: Long, ts: Long, outcome: Outcome) =
        env(seq, ts, SessionEvent.TurnEnd(outcome, numTurns = 1, costUsd = 0.01, usage = zeroUsage))

    @Test
    fun fullTurnTransitionsThroughThinkingWritingToolsDoneAndIdle() {
        val events = mutableListOf(userMsg(1, 1_000))
        // Running justo tras el mensaje del usuario -> Thinking
        assertEquals(
            SessionActivity.Thinking,
            sessionActivity(SessionState.Running, events, waitingForUser = false, nowMs = 1_200),
        )

        // Streaming text_delta -> Writing
        events += delta(2, 1_500, "Let me check ")
        assertEquals(
            SessionActivity.Writing,
            sessionActivity(SessionState.Running, events, waitingForUser = false, nowMs = 1_600),
        )

        // Texto finalizado mantiene Writing < 1,5 s y luego vuelve a Thinking
        events += textFinal(3, 2_000, "Let me check the file.")
        assertEquals(
            SessionActivity.Writing,
            sessionActivity(SessionState.Running, events, waitingForUser = false, nowMs = 2_000 + WRITING_WINDOW_MS - 1),
        )
        assertEquals(
            SessionActivity.Thinking,
            sessionActivity(SessionState.Running, events, waitingForUser = false, nowMs = 2_000 + WRITING_WINDOW_MS),
        )

        // Read -> Working(Reading)
        events += toolUse(4, 3_600, "t1", "Read")
        assertEquals(
            SessionActivity.Working(WorkKind.Reading),
            sessionActivity(SessionState.Running, events, waitingForUser = false, nowMs = 3_700),
        )

        // tool_result cierra Read -> vuelve a Thinking
        events += toolResult(5, 4_000, "t1")
        assertEquals(
            SessionActivity.Thinking,
            sessionActivity(SessionState.Running, events, waitingForUser = false, nowMs = 4_100),
        )

        // Edit -> Working(Editing)
        events += toolUse(6, 4_500, "t2", "Edit")
        assertEquals(
            SessionActivity.Working(WorkKind.Editing),
            sessionActivity(SessionState.Running, events, waitingForUser = false, nowMs = 4_600),
        )
        events += toolResult(7, 5_000, "t2")
        assertEquals(
            SessionActivity.Thinking,
            sessionActivity(SessionState.Running, events, waitingForUser = false, nowMs = 5_100),
        )

        // Bash -> Working(Running)
        events += toolUse(8, 5_500, "t3", "Bash")
        assertEquals(
            SessionActivity.Working(WorkKind.Running),
            sessionActivity(SessionState.Running, events, waitingForUser = false, nowMs = 5_600),
        )
        events += toolResult(9, 6_000, "t3")

        // Respuesta final + turn_end(Success) -> Done brevemente, luego Idle
        events += textFinal(10, 6_500, "All done!")
        events += turnEnd(11, 7_000, Outcome.Success)
        assertEquals(
            SessionActivity.Done,
            sessionActivity(SessionState.Idle, events, waitingForUser = false, nowMs = 7_000),
        )
        assertEquals(
            SessionActivity.Done,
            sessionActivity(SessionState.Idle, events, waitingForUser = false, nowMs = 7_000 + DONE_WINDOW_MS - 1),
        )
        assertEquals(
            SessionActivity.Idle,
            sessionActivity(SessionState.Idle, events, waitingForUser = false, nowMs = 7_000 + DONE_WINDOW_MS),
        )
    }

    @Test
    fun classifiesAllContractToolsAndHandlesParallelToolCalls() {
        for (name in listOf("Read", "Grep", "Glob", "WebFetch", "WebSearch")) {
            assertEquals(WorkKind.Reading, WorkKind.classify(name), name)
        }
        for (name in listOf("Edit", "Write", "MultiEdit", "NotebookEdit")) {
            assertEquals(WorkKind.Editing, WorkKind.classify(name), name)
        }
        for (name in listOf("Bash", "Task", "mcp__potion__board_move", "Unknown")) {
            assertEquals(WorkKind.Running, WorkKind.classify(name), name)
        }

        // Dos herramientas solapadas: cerrar la segunda mantiene activa la primera.
        val events = mutableListOf(
            userMsg(1, 100),
            toolUse(2, 200, "t1", "Grep"),
            toolUse(3, 250, "t2", "Write"),
        )
        assertEquals(
            SessionActivity.Working(WorkKind.Editing),
            sessionActivity(SessionState.Running, events, waitingForUser = false, nowMs = 300),
        )
        events += toolResult(4, 350, "t2")
        assertEquals(
            SessionActivity.Working(WorkKind.Reading),
            sessionActivity(SessionState.Running, events, waitingForUser = false, nowMs = 400),
        )
        events += toolResult(5, 450, "t1")
        assertEquals(
            SessionActivity.Thinking,
            sessionActivity(SessionState.Running, events, waitingForUser = false, nowMs = 500),
        )
    }

    @Test
    fun permissionQuestionErrorStoppedAndStartingTakePrecedence() {
        val events = listOf(userMsg(1, 100), toolUse(2, 200, "t1", "Bash"))
        assertEquals(
            SessionActivity.WaitingPermission,
            sessionActivity(SessionState.WaitingPermission, events, waitingForUser = false, nowMs = 300),
        )
        // Pregunta o permiso pendiente prevalece sobre Running
        assertEquals(
            SessionActivity.WaitingPermission,
            sessionActivity(SessionState.Running, events, waitingForUser = true, nowMs = 300),
        )
        assertEquals(
            SessionActivity.Starting,
            sessionActivity(SessionState.Queued, emptyList(), waitingForUser = false, nowMs = 300),
        )
        assertEquals(
            SessionActivity.Starting,
            sessionActivity(SessionState.Starting, emptyList(), waitingForUser = false, nowMs = 300),
        )
        assertEquals(
            SessionActivity.Error,
            sessionActivity(SessionState.Error, events, waitingForUser = false, nowMs = 300),
        )
        assertEquals(
            SessionActivity.Stopped,
            sessionActivity(SessionState.Stopped, events, waitingForUser = false, nowMs = 300),
        )

        // turn_end Interrupted / Error no dispara el saltito Done
        val interrupted = listOf(userMsg(1, 100), turnEnd(2, 200, Outcome.Interrupted))
        assertEquals(
            SessionActivity.Idle,
            sessionActivity(SessionState.Idle, interrupted, waitingForUser = false, nowMs = 250),
        )
    }

    @Test
    fun incrementalTrackerDeduplicatesSeqAndTagsMatchContract() {
        var t = ActivityTracker()
        val e = toolUse(5, 1_000, "t1", "Grep")
        t = t.apply(e.seq, e.ts, e.event)
        // seq duplicado se ignora
        t = t.apply(5L, 2_000L, SessionEvent.TurnEnd(Outcome.Success, 1, 0.0, zeroUsage))
        val act = t.resolve(SessionState.Running, waitingForUser = false, nowMs = 2_000)
        assertEquals(SessionActivity.Working(WorkKind.Reading), act)
        assertEquals("working:reading", act.tag)
        assertEquals("thinking", SessionActivity.Thinking.tag)
        assertEquals("writing", SessionActivity.Writing.tag)
        assertEquals("working:editing", SessionActivity.Working(WorkKind.Editing).tag)
        assertEquals("working:running", SessionActivity.Working(WorkKind.Running).tag)
    }

    @Test
    fun nextTransitionMsSchedulesWritingAndDoneExpiries() {
        val writing = ActivityTracker().applyAll(listOf(textFinal(1, 2_000, "hi")))
        assertEquals(2_000 + WRITING_WINDOW_MS, writing.nextTransitionMs(SessionState.Running, 2_500))
        assertNull(writing.nextTransitionMs(SessionState.Running, 2_000 + WRITING_WINDOW_MS))

        val done = ActivityTracker().applyAll(listOf(turnEnd(2, 5_000, Outcome.Success)))
        assertEquals(5_000 + DONE_WINDOW_MS, done.nextTransitionMs(SessionState.Idle, 5_500))
        assertNull(done.nextTransitionMs(SessionState.Idle, 5_000 + DONE_WINDOW_MS))
    }
}
