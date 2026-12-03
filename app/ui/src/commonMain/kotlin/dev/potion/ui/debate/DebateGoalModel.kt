package dev.potion.ui.debate

import dev.potion.shared.protocol.CardsDraft
import dev.potion.shared.protocol.ChooseDraft
import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.DebateGoal
import dev.potion.shared.protocol.DebateOutcomeApplied
import dev.potion.shared.protocol.DebateOutcomeStatus
import dev.potion.shared.protocol.DebateStartPayload
import dev.potion.shared.protocol.DecisionDraft
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.shared.protocol.RisksDraft
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject

// Objetivo y resultado de un debate, sin interfaz (docs/features/debates.md). Mismos textos que GPUI.

/** Los tipos de objetivo que se pueden elegir al abrir un debate (los `free` antiguos solo se leen). */
enum class GoalKind(val label: String, val tag: String, val needsFolder: Boolean) {
    Choose("Choose between options", "debate_goal_choose", false),
    Decision("Draft a decision", "debate_goal_decision", true),
    Cards("Plan cards", "debate_goal_cards", true),
    Risks("Find risks", "debate_goal_risks", false),
}

fun goalLabel(goal: DebateGoal): String = when (goal) {
    is DebateGoal.Choose -> GoalKind.Choose.label
    is DebateGoal.Decision -> GoalKind.Decision.label
    is DebateGoal.Cards -> GoalKind.Cards.label
    is DebateGoal.Risks -> GoalKind.Risks.label
    DebateGoal.Free -> "Free discussion"
}

const val MIN_OPTIONS = 2
const val MAX_OPTIONS = 5

private fun PersonaSummary.isCoordinator() = role == "coordinador"

/** Hay que elegir moderador cuando el grupo no tiene coordinador (el coordinador redacta si está). */
fun needsModerator(picked: List<PersonaSummary>): Boolean = picked.size >= 2 && picked.none { it.isCoordinator() }

/** Lo que hay en el formulario «New debate». [toPayload] da null mientras no se pueda empezar. */
data class NewDebateForm(
    val kind: GoalKind = GoalKind.Choose,
    val question: String = "",
    val options: List<String> = listOf("", ""),
    val topic: String = "",
    val projectDir: String? = null,
    val personaIds: List<String> = emptyList(),
    val moderatorId: String? = null,
    val maxTurns: String = "8",
) {
    fun goal(): DebateGoal? {
        val q = question.trim()
        if (q.isEmpty()) return null
        return when (kind) {
            GoalKind.Choose -> options.map { it.trim() }.filter { it.isNotEmpty() }
                .takeIf { it.size in MIN_OPTIONS..MAX_OPTIONS }?.let { DebateGoal.Choose(q, it) }
            GoalKind.Decision -> DebateGoal.Decision(q)
            GoalKind.Cards -> DebateGoal.Cards(q)
            GoalKind.Risks -> DebateGoal.Risks(q)
        }
    }

    fun toPayload(personas: List<PersonaSummary>): DebateStartPayload? {
        if (personaIds.size < 2) return null
        val goal = goal() ?: return null
        val dir = projectDir?.trim()?.ifEmpty { null }
        if (kind.needsFolder && dir == null) return null
        val turns = maxTurns.toIntOrNull()?.takeIf { it in 1..dev.potion.shared.protocol.DEBATE_MAX_TURNS } ?: return null
        val picked = personaIds.mapNotNull { id -> personas.firstOrNull { it.id == id } }
        val moderator = if (needsModerator(picked)) moderatorId?.takeIf { it in personaIds } ?: personaIds.first() else null
        return DebateStartPayload(topic.trim().ifEmpty { question.trim() }, personaIds, turns, goal, dir, moderator)
    }

    fun withOption(index: Int, text: String) = copy(options = options.mapIndexed { i, o -> if (i == index) text else o })
    fun addOption() = if (options.size < MAX_OPTIONS) copy(options = options + "") else this
    fun removeOption(index: Int) = if (options.size > MIN_OPTIONS) copy(options = options.filterIndexed { i, _ -> i != index }) else this
}

/** El borrador del resultado con su tipo, según el objetivo del debate. */
sealed interface OutcomeDraft {
    data class Choose(val draft: ChooseDraft) : OutcomeDraft
    data class Decision(val draft: DecisionDraft) : OutcomeDraft
    data class Cards(val draft: CardsDraft) : OutcomeDraft
    data class Risks(val draft: RisksDraft) : OutcomeDraft
}

/** Lee el borrador (llega sin tipo): null si no hay o no encaja con el objetivo. */
fun readDraft(goal: DebateGoal, json: JsonObject?): OutcomeDraft? {
    json ?: return null
    return runCatching {
        when (goal) {
            is DebateGoal.Choose -> OutcomeDraft.Choose(ProtocolJson.decodeFromJsonElement(ChooseDraft.serializer(), json))
            is DebateGoal.Decision -> OutcomeDraft.Decision(ProtocolJson.decodeFromJsonElement(DecisionDraft.serializer(), json))
            is DebateGoal.Cards -> OutcomeDraft.Cards(ProtocolJson.decodeFromJsonElement(CardsDraft.serializer(), json))
            is DebateGoal.Risks -> OutcomeDraft.Risks(ProtocolJson.decodeFromJsonElement(RisksDraft.serializer(), json))
            DebateGoal.Free -> null
        }
    }.getOrNull()
}

fun OutcomeDraft.toJson(): JsonObject = when (this) {
    is OutcomeDraft.Choose -> ProtocolJson.encodeToJsonElement(ChooseDraft.serializer(), draft)
    is OutcomeDraft.Decision -> ProtocolJson.encodeToJsonElement(DecisionDraft.serializer(), draft)
    is OutcomeDraft.Cards -> ProtocolJson.encodeToJsonElement(CardsDraft.serializer(), draft)
    is OutcomeDraft.Risks -> ProtocolJson.encodeToJsonElement(RisksDraft.serializer(), draft)
}.jsonObject

/** «Saved docs/decisions/0002-…md», «3 cards added to Backlog» o «Choice saved». */
fun appliedLine(applied: DebateOutcomeApplied?): String = when {
    applied?.path != null -> "Saved ${applied.path}"
    applied?.cardIds != null -> applied.cardIds!!.size.let { n -> if (n == 1) "1 card added to Backlog" else "$n cards added to Backlog" }
    else -> "Choice saved"
}

/** El debate tiene un resultado esperando tu aprobación (pastilla «Result ready» en la lista). */
val Debate.resultReady: Boolean get() = outcome?.status == DebateOutcomeStatus.Proposed
