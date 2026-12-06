package dev.potion.shared

import dev.potion.shared.protocol.FolderListing
import dev.potion.shared.protocol.MessageFrom
import dev.potion.shared.protocol.GithubRepo
import dev.potion.shared.protocol.PermissionRequest
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.shared.protocol.Quota
import dev.potion.shared.protocol.SessionEvent
import dev.potion.shared.protocol.SessionEventEnvelope
import dev.potion.shared.protocol.SessionStarter
import dev.potion.shared.protocol.SessionSummary
import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Contrato con el hub: los mismos fixtures que valida hub/test/protocol-fixtures.test.ts contra zod
 * se decodifican aquí con las clases Kotlin, en modo estricto (un campo que la app no conoce falla).
 */
class ProtocolFixturesTest {
    private val dir = File(System.getProperty("potion.protocolExamples") ?: error("falta potion.protocolExamples"))
    private val strict = Json(ProtocolJson) { ignoreUnknownKeys = false }

    private fun <T> read(name: String, s: KSerializer<T>): T = strict.decodeFromString(s, File(dir, name).readText())

    @Test fun personas() {
        val list = read("personas.json", ListSerializer(PersonaSummary.serializer()))
        assertEquals("ada", list.first().id)
    }

    @Test fun sessions() {
        val list = read("sessions.json", ListSerializer(SessionSummary.serializer()))
        assertTrue(list.isNotEmpty())
        // El worker en un worktree pertenece al proyecto de su coordinador (docs/features/selector-environment.md).
        assertEquals("/home/user/coding/potion", list.first { it.id == "s-kai-1" }.environmentKey)
        assertEquals(listOf(4, 1), list.groupBy { it.environmentKey }.values.map { it.size })
        // Hub antiguo (sin el campo): su projectDir. null explícito: chat sin carpeta.
        fun session(env: String) = strict.decodeFromString(
            SessionSummary.serializer(),
            """{"id":"c","personaId":"ada","projectDir":"/w/potion-kai1"$env,"title":"t","state":"idle","createdAt":1,"updatedAt":2}""",
        )
        assertEquals("/w/potion-kai1", session("").environmentKey)
        assertEquals(null, session(""","environment":null""").environmentKey)
        // Quién la abrió (docs/features/chats-de-agentes.md): las dos tuyas y las tres que lanzó Ada.
        assertEquals(setOf("s-ada-1", "s-kai-2"), list.filter { it.isMine }.map { it.id }.toSet())
        assertTrue(list.filterNot { it.isMine }.all { it.starter == SessionStarter.Agent })
        // Hub antiguo (sin startedBy): con padre es tarea de agente; sin padre, tuya. Valor desconocido: igual.
        assertEquals(SessionStarter.Agent, session(""","parentSessionId":"p"""").starter)
        assertTrue(session("").isMine)
        assertEquals(SessionStarter.Review, session(""","startedBy":"review"""").starter)
        assertTrue(session(""","startedBy":"futuro"""").isMine)
    }

    @Test fun permissions() {
        val list = read("permissions.json", ListSerializer(PermissionRequest.serializer()))
        assertTrue(list.any { it.defaultToNo })
    }

    @Test fun quota() {
        assertEquals(0.72, read("quota.json", Quota.serializer()).fiveHour?.utilization)
    }

    @Test fun carpetasYRepos() {
        assertEquals(listOf(true, false, true), read("folders.json", FolderListing.serializer()).entries.map { it.isGit })
        assertEquals("potion", read("github-repos.json", ListSerializer(GithubRepo.serializer())).first().name)
    }

    @Test fun cambiosYMemoria() {
        assertEquals(41, read("session-changes.json", dev.potion.shared.protocol.WorkspaceChanges.serializer()).files[1].added)
        assertEquals("kvm-turn", read("persona-memory.json", ListSerializer(dev.potion.shared.protocol.MemoryNote.serializer()))[1].hook)
    }

    @Test fun tablero() {
        val cards = read("board.json", ListSerializer(dev.potion.shared.protocol.Card.serializer()))
        assertEquals(setOf("/home/user/coding/potion"), cards.map { it.environmentKey }.toSet(), "con environment o, si falta, projectDir")
        assertEquals(dev.potion.shared.protocol.CardStatus.entries.toSet(), cards.map { it.status }.toSet(), "una tarjeta por columna")
        assertEquals(dev.potion.shared.protocol.Actor.Session("s-vera-1", "vera"), cards.first { it.id == "card-4" }.verdicts.single().by)
        assertEquals(dev.potion.shared.protocol.Actor.Human, cards.first { it.id == "card-6" }.evidence.single().addedBy)
    }

    @Test fun terminalYTareas() {
        val tasks = read("background-tasks.json", ListSerializer(dev.potion.shared.protocol.BackgroundTask.serializer()))
        assertEquals(listOf(null, 1763999300000L, 1763998600000L), tasks.map { it.endedAt })
        assertTrue(read("terminal-open.json", dev.potion.shared.protocol.TerminalInfo.serializer()).backlog.contains(''))
    }

    @Test fun evals() {
        val list = read("evals.json", ListSerializer(dev.potion.shared.protocol.EvalResult.serializer()))
        assertEquals(2, list.size)
        assertEquals("ev-1", list.first().id)
        assertEquals("kai", list.first().basePersonaId)
        assertEquals("soul-breve", list.first().winner)
        assertEquals(listOf(9.0, 4.0), list.first().scores.map { it.score })
    }

    @Test fun rutinas() {
        val list = read("routines.json", ListSerializer(dev.potion.shared.protocol.Routine.serializer()))
        assertEquals(4, list.size)
        assertEquals(
            listOf(
                dev.potion.shared.protocol.RoutineSchedule.Daily(9, 0),
                dev.potion.shared.protocol.RoutineSchedule.Weekly(1, 10, 30),
                dev.potion.shared.protocol.RoutineSchedule.Interval(60),
                dev.potion.shared.protocol.RoutineSchedule.Cron("30 8 * * 1-5"),
            ),
            list.map { it.schedule },
        )
        // Las rutinas v1 leen los valores por defecto; la v2 trae acceso, zona y estadísticas.
        assertEquals(dev.potion.shared.protocol.RoutineAccess(), list[0].access)
        val v2 = list[3]
        assertEquals(listOf("git status", "git log"), v2.access.commands)
        assertEquals("Europe/Madrid", v2.timezone)
        assertEquals(dev.potion.shared.protocol.RoutineMissedRuns.Skip, v2.missedRuns)
        assertEquals(dev.potion.shared.protocol.RoutineNotify.Always, v2.notify)
        assertEquals(dev.potion.shared.protocol.RoutineRunStatus.Missed, v2.recent.last())
        assertEquals(2, v2.failureStreak)
    }

    /** Debates con objetivo (0047): los cuatro tipos con su resultado propuesto. */
    @Test fun debatesConObjetivo() {
        val list = read("debates.json", ListSerializer(dev.potion.shared.protocol.Debate.serializer()))
        assertEquals(4, list.size)
        assertEquals(
            listOf("choose", "decision", "cards", "risks"),
            list.map { it.goal::class.simpleName!!.lowercase() },
        )
        assertEquals(listOf("SQLite (bun:sqlite)", "JSON files on disk", "Embedded PostgreSQL"), (list[0].goal as dev.potion.shared.protocol.DebateGoal.Choose).options)
        list.forEach { assertEquals(dev.potion.shared.protocol.DebateOutcomeStatus.Proposed, it.outcome?.status) }
        assertEquals("ada", list[0].moderatorId)
    }

    @Test fun propuestasDeMemoria() {
        val list = read("memory-proposals.json", ListSerializer(dev.potion.shared.protocol.MemoryProposal.serializer()))
        assertEquals(2, list.size)
        assertEquals(
            listOf(dev.potion.shared.protocol.MemoryProposalStatus.Pending, dev.potion.shared.protocol.MemoryProposalStatus.Approved),
            list.map { it.status },
        )
    }

    @Test fun setsDePreguntas() {
        val list = read("question-sets.json", ListSerializer(dev.potion.shared.protocol.QuestionSet.serializer()))
        assertEquals(listOf(8, 1), list.map { it.questions.size })
        assertEquals("a", list[0].questions[0].options.first { it.recommended == true }.id)
        assertEquals(listOf("a"), list[1].answers?.get("q1")?.options)
    }

    @Test fun sessionEventsCubrenTodosLosTipos() {
        val list = read("session-events.json", ListSerializer(SessionEventEnvelope.serializer()))
        val kinds = list.map { it.event::class }.toSet()
        val all = setOf(
            SessionEvent.UserMessage::class, SessionEvent.TextDelta::class, SessionEvent.Text::class, SessionEvent.ToolUse::class,
            SessionEvent.ToolResult::class, SessionEvent.TurnEnd::class, SessionEvent.RuntimeError::class,
        )
        assertEquals(all, kinds, "cada kind del protocolo tiene un fixture")
    }

    @Test fun mensajesDelSistema() {
        val list = read("system-messages.json", ListSerializer(SessionEventEnvelope.serializer()))
        val from = list.mapNotNull { (it.event as? SessionEvent.UserMessage)?.let { m -> m.from } }
        assertEquals(null, (list.first().event as SessionEvent.UserMessage).from, "sin from: tuyo")
        assertEquals(MessageFrom("agent", sessionId = "s-ada-1", personaId = "ada"), from.first { it.isAgent })
        assertEquals(listOf("child_turn", "gate", "verdict", "review"), from.filterNot { it.isAgent }.map { it.topic })
        // Un hub más nuevo (topic o kind desconocidos) no rompe la decodificación.
        val future = strict.decodeFromString(SessionEvent.serializer(), """{"kind":"user_message","text":"x","mode":"queue","from":{"kind":"robot","topic":"nuevo"}}""")
        assertEquals("nuevo", (future as SessionEvent.UserMessage).from?.topic)
    }

    @Test fun planesYVersion() {
        val plans = read("plan-reviews.json", ListSerializer(dev.potion.shared.protocol.PlanReview.serializer()))
        assertEquals(listOf(dev.potion.shared.protocol.PlanStatus.Pending, dev.potion.shared.protocol.PlanStatus.Approved), plans.map { it.status })
        assertEquals(dev.potion.shared.protocol.PlanAuthor.User, plans[1].versions.last().author)
        val v = read("plan-version.json", dev.potion.shared.protocol.PlanVersion.serializer())
        assertEquals(2, v.version)
    }

    @Test fun sesionesSueltasRuntimesYHistorial() {
        val runtimes = read("loose-runtimes.json", ListSerializer(dev.potion.shared.protocol.LooseRuntimeInfo.serializer()))
        assertEquals(
            listOf(dev.potion.shared.protocol.LooseRuntime.Claude, dev.potion.shared.protocol.LooseRuntime.Opencode, dev.potion.shared.protocol.LooseRuntime.Agy),
            runtimes.map { it.runtime },
        )
        assertEquals(listOf(true, true, false), runtimes.map { it.canFork })
        assertTrue(runtimes.all { it.searched.isNotEmpty() })

        val sessions = read("loose-sessions.json", ListSerializer(dev.potion.shared.protocol.LooseSession.serializer()))
        assertEquals(listOf("cc-9f8e7d6c", "ses_oc_42", "conv-agy-7"), sessions.map { it.id })
        assertEquals(listOf(null, "node-laptop-1", null), sessions.map { it.nodeId })
        assertEquals(true, sessions.last().inUse)
        assertEquals(false, sessions.last().canFork)

        val history = read("loose-history.json", dev.potion.shared.protocol.LooseHistory.serializer())
        assertEquals(
            listOf(dev.potion.shared.protocol.LooseMessageRole.User, dev.potion.shared.protocol.LooseMessageRole.Assistant),
            history.messages.map { it.role },
        )
    }

    @Test fun maquinas() {
        val nodes = read("nodes.json", ListSerializer(dev.potion.shared.protocol.NodeSummary.serializer()))
        assertEquals(listOf("laptop", "mac-mini"), nodes.map { it.name })
        assertEquals(listOf(true, false), nodes.map { it.online })
        assertEquals(listOf("claude"), nodes.last().runtimes)
    }

    /** Plan y subagentes (0049): petición y aviso `session.crew` llevan lo mismo. */
    @Test fun planYSubagentes() {
        val crew = read("session-crew.json", dev.potion.shared.protocol.SessionCrew.serializer())
        val plan = crew.plan!!
        assertEquals(dev.potion.shared.protocol.CrewPhase.Delegate, plan.phase)
        assertEquals(2 to 5, plan.done to plan.total)
        assertEquals(listOf(3, 4), plan.tasks.last().after)
        assertEquals(listOf("t3", "t1", "t2"), crew.agents.map { it.id })
        assertEquals(
            listOf(dev.potion.shared.protocol.CrewAgentStatus.Done, dev.potion.shared.protocol.CrewAgentStatus.Running, dev.potion.shared.protocol.CrewAgentStatus.Running),
            crew.agents.map { it.status },
        )
        assertEquals("Light/dark toggle", crew.agents[1].stepNote)
        assertEquals(null, crew.agents[2].model)
        val event = dev.potion.shared.protocol.HubMessageCodec.decode("""{"type":"session.crew","ts":1,"payload":${File(dir, "session-crew.json").readText()}}""")
        assertEquals(crew, (event as dev.potion.shared.protocol.HubMessage.SessionCrew).crew)
    }

    /** Autodespliegue (0050): Ajustes → Hub → «Version». */
    @Test fun despliegue() {
        val info = read("deploy-status.json", dev.potion.shared.protocol.DeployInfo.serializer())
        assertEquals("0.2.0" to "77edd7f", info.version to info.commit)
        assertEquals(3 to "a1b2c3d", info.behind to info.latest)
        assertEquals(dev.potion.shared.protocol.DeployState.Done, info.status?.state)
        assertEquals(listOf("laptop" to "updated"), info.status?.nodes?.map { it.name to it.result })
    }
}
