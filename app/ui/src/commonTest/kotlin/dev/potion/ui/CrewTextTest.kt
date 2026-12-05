package dev.potion.ui

import dev.potion.shared.protocol.CrewAgent
import dev.potion.shared.protocol.CrewAgentStatus
import dev.potion.shared.protocol.CrewPhase
import dev.potion.shared.protocol.CrewPlan
import dev.potion.shared.protocol.SessionCrew
import dev.potion.ui.components.modelLabel
import dev.potion.ui.crew.agentMascot
import dev.potion.ui.crew.agentMetaText
import dev.potion.ui.crew.agentStatusText
import dev.potion.ui.crew.agentsCountText
import dev.potion.ui.crew.durationText
import dev.potion.ui.crew.planCountText
import dev.potion.ui.crew.planFraction
import dev.potion.ui.crew.planPhaseText
import dev.potion.ui.crew.showsBand
import dev.potion.ui.crew.tokensText
import dev.potion.ui.mascot.MascotState
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Textos de docs/features/plan-y-subagentes.md (estados 2–8). */
class CrewTextTest {
    private val plan = CrewPlan("Dark mode", CrewPhase.Delegate, 5, 2, false, emptyList(), 1L)
    private val running = CrewAgent(
        "t1", type = "general-purpose", description = "Write theme tests", status = CrewAgentStatus.Running,
        model = "claude-sonnet-5-5", contextTokens = 68_000, tokens = 52_000, stepDone = 2, stepTotal = 5, stepNote = "Light/dark toggle", startedAt = 1L,
    )

    @Test fun laBarraSaleConPlanOSubagentes() {
        assertFalse(null.showsBand())
        assertFalse(SessionCrew("s", null, emptyList()).showsBand())
        assertTrue(SessionCrew("s", plan, emptyList()).showsBand())
        assertTrue(SessionCrew("s", null, listOf(running)).showsBand())
    }

    @Test fun faseCuentaYBarraDelPlan() {
        assertEquals("Delegate", planPhaseText(plan))
        assertEquals("2/5 tasks", planCountText(plan))
        assertEquals(0.4f, planFraction(plan))
        assertEquals("Done", planPhaseText(plan.copy(finished = true)))
        assertEquals(1f, planFraction(plan.copy(finished = true)))
        assertEquals(0f, planFraction(plan.copy(total = 0, done = 0)))
        assertEquals("1 agent", agentsCountText(1))
        assertEquals("3 agents", agentsCountText(3))
    }

    @Test fun estadoDeCadaSubagente() {
        assertEquals("2/5 · Light/dark toggle", agentStatusText(running))
        assertEquals("2/5", agentStatusText(running.copy(stepNote = null)))
        val noSteps = running.copy(stepDone = null, stepTotal = null, stepNote = null)
        assertEquals("Running", agentStatusText(noSteps))
        assertEquals("Starting…", agentStatusText(noSteps.copy(contextTokens = 0)))
        val done = noSteps.copy(status = CrewAgentStatus.Done, durationMs = 95_000, tokens = 41_200)
        assertEquals("Done · 1 min 35 s · 41.2k tokens", agentStatusText(done))
        assertEquals("Failed", agentStatusText(running.copy(status = CrewAgentStatus.Failed)))
        assertEquals("Stopped", agentStatusText(running.copy(status = CrewAgentStatus.Stopped)))
    }

    @Test fun modeloYContexto() {
        assertEquals("Sonnet 5.5 · 34 % context", agentMetaText(running))
        assertEquals("34 % context", agentMetaText(running.copy(model = null)))
        assertNull(agentMetaText(running.copy(model = null, contextTokens = 0)))
        assertEquals("Haiku 5.5", modelLabel("claude-haiku-5-5"))
        assertEquals("claude-x", modelLabel("claude-x"))
    }

    @Test fun duracionesYTokens() {
        assertEquals("0 s", durationText(400))
        assertEquals("35 s", durationText(35_000))
        assertEquals("1 min 35 s", durationText(95_000))
        assertEquals("2 min", durationText(120_000))
        assertEquals("1 h 5 min", durationText(3_900_000))
        assertEquals("2 h", durationText(7_200_000))
        assertEquals("950", tokensText(950))
        assertEquals("41.2k", tokensText(41_200))
        assertEquals("68k", tokensText(68_000))
        assertEquals("1.2M", tokensText(1_250_000))
    }

    @Test fun mascotaPorEstado() {
        assertEquals(MascotState.WorkingRunning, agentMascot(CrewAgentStatus.Running))
        assertEquals(MascotState.Done, agentMascot(CrewAgentStatus.Done))
        assertEquals(MascotState.Error, agentMascot(CrewAgentStatus.Failed))
        assertEquals(MascotState.Error, agentMascot(CrewAgentStatus.Stopped))
    }
}
