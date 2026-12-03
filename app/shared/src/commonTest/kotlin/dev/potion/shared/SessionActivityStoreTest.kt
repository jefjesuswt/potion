package dev.potion.shared

import dev.potion.shared.data.SessionActivityStore
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.SessionEvent
import dev.potion.shared.protocol.SessionEventEnvelope
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.session.SessionActivity
import dev.potion.shared.session.WorkKind
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class SessionActivityStoreTest {
    private fun env(seq: Long, sessionId: String, event: SessionEvent) = SessionEventEnvelope(seq, sessionId, ts = seq, event = event)

    @Test fun losEventosDelHubYElHistorialAlimentanElRastreadorDeCadaSesion() = runTest {
        val api = FakeApi()
        val store = SessionActivityStore(api, backgroundScope)

        api.messages.emit(HubMessage.Event(env(1, "s1", SessionEvent.ToolUse("t1", "Bash", "Bash"))))
        runCurrent()
        assertEquals(SessionActivity.Working(WorkKind.Running), store.activities.value.getValue("s1").resolve(SessionState.Running, false, 1))
        assertNull(store.activities.value["s2"])

        store.applyHistory("s2", listOf(env(1, "s2", SessionEvent.ToolUse("t2", "Bash", "Bash"))))
        assertEquals(SessionActivity.Working(WorkKind.Running), store.activities.value.getValue("s2").resolve(SessionState.Running, false, 1))

        // Un evento repetido (mismo seq) no cambia nada.
        val before = store.activities.value
        api.messages.emit(HubMessage.Event(env(1, "s1", SessionEvent.ToolUse("t1", "Bash", "Bash"))))
        runCurrent()
        assertEquals(before, store.activities.value)
    }
}
