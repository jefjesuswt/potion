package dev.potion.shared

import dev.potion.shared.protocol.SessionEvent
import dev.potion.shared.protocol.SessionEventEnvelope
import dev.potion.shared.protocol.Usage
import dev.potion.shared.transcript.Transcript
import dev.potion.shared.transcript.TranscriptItem
import dev.potion.shared.transcript.TranscriptReducer
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class TranscriptReducerTest {
    private fun ev(seq: Long?, e: SessionEvent) = SessionEventEnvelope(seq, "s1", ts = seq ?: 0, event = e)
    private val usage = Usage(0, 0, 0, 0)

    @Test fun losDeltasSeAcumulanYElTextoFinalLosSustituye() {
        val t = TranscriptReducer.reduceAll(
            Transcript.Empty,
            listOf(
                ev(null, SessionEvent.TextDelta("m1", "Ho")),
                ev(null, SessionEvent.TextDelta("m1", "la")),
            ),
        )
        val streaming = t.items.single() as TranscriptItem.Agent
        assertEquals("Hola", streaming.text)
        assertTrue(streaming.streaming)

        val done = TranscriptReducer.reduce(t, ev(5, SessionEvent.Text("m1", "Hola, Ada."))).items.single() as TranscriptItem.Agent
        assertEquals("Hola, Ada.", done.text)
        assertFalse(done.streaming)
    }

    @Test fun unEventoConSeqYaVistoSeIgnora() {
        val once = TranscriptReducer.reduce(Transcript.Empty, ev(3, SessionEvent.UserMessage("hola", SessionEvent.UserMessage.Mode.Steer)))
        val twice = TranscriptReducer.reduce(once, ev(3, SessionEvent.UserMessage("hola", SessionEvent.UserMessage.Mode.Steer)))
        val older = TranscriptReducer.reduce(twice, ev(2, SessionEvent.UserMessage("viejo", SessionEvent.UserMessage.Mode.Steer)))
        assertEquals(1, older.items.size)
        assertEquals(3, older.lastSeq)
    }

    @Test fun elResultadoDeUnaHerramientaCompletaSuFila() {
        val t = TranscriptReducer.reduceAll(
            Transcript.Empty,
            listOf(
                ev(1, SessionEvent.ToolUse("tu1", "Bash", "Bash · ls", null)),
                ev(2, SessionEvent.ToolResult("tu1", isError = true, summary = "exit 1 boom", output = "exit 1\nboom")),
            ),
        )
        val tool = t.items.single() as TranscriptItem.Tool
        assertEquals("exit 1 boom", tool.result)
        assertEquals("exit 1\nboom", tool.output)
        assertTrue(tool.isError)
        assertFalse(tool.running)
    }

    @Test fun unTurnoQueTerminaSinTextoFinalDejaDeEscribir() {
        val t = TranscriptReducer.reduceAll(
            Transcript.Empty,
            listOf(
                ev(null, SessionEvent.TextDelta("m1", "Empiezo")),
                ev(4, SessionEvent.TurnEnd(SessionEvent.TurnEnd.Outcome.Interrupted, 1, 0.01, usage)),
            ),
        )
        assertFalse((t.items.first() as TranscriptItem.Agent).streaming)
        assertTrue(t.items.last() is TranscriptItem.TurnEnded)
    }

    @Test fun alInterrumpirElTextoFinalConOtroIdSustituyeAlQueSeEscribia() {
        val t = TranscriptReducer.reduceAll(
            Transcript.Empty,
            listOf(
                ev(null, SessionEvent.TextDelta("stream:0", "uno\ndos\nnue")),
                ev(7, SessionEvent.Text("final:0", "uno\ndos\nnue")),
            ),
        )
        val only = t.items.single() as TranscriptItem.Agent
        assertEquals("uno\ndos\nnue", only.text)
        assertFalse(only.streaming)
    }

    @Test fun elContextoSeEstimaPorLlamadaDelUltimoTurno() {
        val t = TranscriptReducer.reduceAll(
            Transcript.Empty,
            listOf(
                ev(1, SessionEvent.TurnEnd(SessionEvent.TurnEnd.Outcome.Success, 1, 0.0, Usage(10, 5, 1000, 90))),
                ev(2, SessionEvent.TurnEnd(SessionEvent.TurnEnd.Outcome.Success, 2, 0.0, Usage(0, 5, 3000, 1000))),
            ),
        )
        assertEquals(2000, t.contextTokens)
    }
}
