package dev.potion.ui

import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionKind
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.sessions.agentTasks
import dev.potion.ui.sessions.mine
import dev.potion.ui.sessions.runningLabel
import dev.potion.ui.sessions.taskOrigin
import dev.potion.ui.sessions.taskPersonas
import dev.potion.ui.sessions.tasksOfPersona
import kotlin.test.Test
import kotlin.test.assertEquals

/** Lógica de tus chats y las tareas de agentes (docs/features/chats-de-agentes.md). */
class AgentTasksTest {
    private fun s(id: String, persona: String, state: SessionState, updated: Long, by: String? = null, parent: String? = null, kind: SessionKind? = null) =
        SessionSummary(id, persona, "/p", id, state, parentSessionId = parent, createdAt = 1, updatedAt = updated, startedBy = by, kind = kind)

    private val personas = listOf("ada" to "Ada", "kai" to "Kai", "vera" to "Vera", "largo" to "Largo").map { (id, n) -> PersonaSummary(id, n, "dev", "m") }

    private val ada = s("ada", "ada", SessionState.Running, 50, by = "you")
    private val kaiLogin = s("kai-login", "kai", SessionState.Running, 10, by = "agent", parent = "ada")
    private val veraVerify = s("vera", "vera", SessionState.Stopped, 40, by = "agent", parent = "ada")
    private val kaiQueued = s("kai-queued", "kai", SessionState.Queued, 60, by = "agent", parent = "ada")
    private val review = s("review", "vera", SessionState.Idle, 30, by = "review")
    private val waiting = s("waiting", "largo", SessionState.Idle, 5, by = "routine")
    private val loose = s("loose", "loose-claude", SessionState.Idle, 70, by = "agent", kind = SessionKind.Loose)
    private val all = listOf(ada, kaiLogin, veraVerify, kaiQueued, review, waiting, loose)

    @Test fun tusChatsYTareas() {
        assertEquals(listOf("ada"), all.mine().map { it.id })
        // Primero lo que te espera (pregunta pendiente), luego lo que trabaja, luego por updatedAt; sin los sueltos.
        assertEquals(
            listOf("waiting", "kai-login", "kai-queued", "vera", "review"),
            agentTasks(all, mapOf("waiting" to 1)).map { it.id },
        )
    }

    @Test fun hubAntiguoSinStartedBy() {
        val old = listOf(s("a", "ada", SessionState.Idle, 1), s("b", "kai", SessionState.Idle, 2, parent = "a"))
        assertEquals(listOf("a"), old.mine().map { it.id })
        assertEquals(listOf("b"), agentTasks(old).map { it.id })
    }

    @Test fun contadorYOrigen() {
        val tasks = agentTasks(all)
        assertEquals("1 running", runningLabel(tasks))
        assertEquals("0 running", runningLabel(emptyList()))
        assertEquals("from Ada", taskOrigin(kaiLogin, all, personas))
        assertEquals("Review", taskOrigin(review, all, personas))
        assertEquals("Routine", taskOrigin(waiting, all, personas))
        assertEquals("Agent", taskOrigin(s("x", "kai", SessionState.Idle, 1, by = "agent", parent = "gone"), all, personas))
        assertEquals(null, taskOrigin(ada, all, personas))
    }

    @Test fun chipsDePersona() {
        val tasks = agentTasks(all)
        assertEquals(listOf("Ada", "Kai", "Vera", "Largo"), taskPersonas(tasks, all, personas).map { it.name })
        assertEquals(listOf("vera", "review"), tasksOfPersona(tasks, "vera", all).map { it.id })
        // Ada: las que lanzó ella.
        assertEquals(setOf("kai-login", "kai-queued", "vera"), tasksOfPersona(tasks, "ada", all).map { it.id }.toSet())
        assertEquals(tasks, tasksOfPersona(tasks, null, all))
    }
}
