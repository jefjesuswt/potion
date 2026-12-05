package dev.potion.ui.crew

import dev.potion.shared.protocol.CrewAgent
import dev.potion.shared.protocol.CrewAgentStatus
import dev.potion.shared.protocol.CrewPhase
import dev.potion.shared.protocol.CrewPlan
import dev.potion.shared.protocol.SessionCrew
import dev.potion.ui.components.CONTEXT_WINDOW_TOKENS
import dev.potion.ui.components.modelLabel
import dev.potion.ui.mascot.MascotState

// Textos de la barra y el detalle de plan y subagentes (docs/features/plan-y-subagentes.md, «Textos», en inglés).

/** La barra sale si la sesión tiene plan o algún subagente (estados 2, 3 y 8). */
fun SessionCrew?.showsBand(): Boolean = this != null && (plan != null || agents.isNotEmpty())

fun phaseLabel(phase: CrewPhase): String = when (phase) {
    CrewPhase.Plan -> "Plan"
    CrewPhase.Design -> "Design"
    CrewPhase.Delegate -> "Delegate"
    CrewPhase.Review -> "Review"
    CrewPhase.Close -> "Close"
}

/** La fase o, con el plan terminado, «Done». */
fun planPhaseText(plan: CrewPlan): String = if (plan.finished) "Done" else phaseLabel(plan.phase)

fun planCountText(plan: CrewPlan): String = "${plan.done}/${plan.total} tasks"

/** Lo que llena la barra (0–1): llena si el plan terminó. */
fun planFraction(plan: CrewPlan): Float = when {
    plan.finished -> 1f
    plan.total <= 0 -> 0f
    else -> (plan.done.toFloat() / plan.total).coerceIn(0f, 1f)
}

fun agentsCountText(n: Int): String = if (n == 1) "1 agent" else "$n agents"

/**
 * Estado de un subagente (estados 5–7): «2/5 · Light/dark toggle» con pasos; si no, «Running» o «Starting…»
 * (aún sin contexto); «Done · 1 min 35 s · 41.2k tokens»; «Failed»; «Stopped».
 */
fun agentStatusText(a: CrewAgent): String = when (a.status) {
    CrewAgentStatus.Running -> when {
        a.stepDone != null && a.stepTotal != null -> listOfNotNull("${a.stepDone}/${a.stepTotal}", a.stepNote?.takeIf { it.isNotBlank() }).joinToString(" · ")
        a.contextTokens == 0L -> "Starting…"
        else -> "Running"
    }
    CrewAgentStatus.Done -> "Done · ${durationText(a.durationMs)} · ${tokensText(a.tokens)} tokens"
    CrewAgentStatus.Failed -> "Failed"
    CrewAgentStatus.Stopped -> "Stopped"
}

/** «Sonnet 5.5 · 34 % context»: lo que haya de modelo y contexto; null si no hay nada. */
fun agentMetaText(a: CrewAgent): String? =
    listOfNotNull(a.model?.let { modelLabel(it) }, a.contextTokens.takeIf { it > 0 }?.let { contextText(it) })
        .joinToString(" · ").ifEmpty { null }

/** «34 % context» sobre la ventana de [CONTEXT_WINDOW_TOKENS]. */
fun contextText(tokens: Long): String = "${(tokens * 100 / CONTEXT_WINDOW_TOKENS).coerceIn(0, 100)} % context"

/** «35 s», «1 min 35 s», «2 min», «1 h 5 min». */
fun durationText(ms: Long): String {
    val s = (ms / 1_000).coerceAtLeast(0)
    return when {
        s < 60 -> "$s s"
        s < 3_600 -> if (s % 60 == 0L) "${s / 60} min" else "${s / 60} min ${s % 60} s"
        else -> if (s / 60 % 60 == 0L) "${s / 3_600} h" else "${s / 3_600} h ${s / 60 % 60} min"
    }
}

/** «950», «41.2k», «68k», «1.2M»: un decimal como mucho. */
fun tokensText(n: Long): String = when {
    n >= 1_000_000 -> oneDecimal(n / 100_000) + "M"
    n >= 1_000 -> oneDecimal(n / 100) + "k"
    else -> "$n"
}

private fun oneDecimal(tenths: Long): String = if (tenths % 10 == 0L) "${tenths / 10}" else "${tenths / 10}.${tenths % 10}"

/** La mascota de un subagente: trabajando en marcha, contenta al terminar y con error si falló o se detuvo. */
fun agentMascot(status: CrewAgentStatus): MascotState = when (status) {
    CrewAgentStatus.Running -> MascotState.WorkingRunning
    CrewAgentStatus.Done -> MascotState.Done
    CrewAgentStatus.Failed, CrewAgentStatus.Stopped -> MascotState.Error
}
