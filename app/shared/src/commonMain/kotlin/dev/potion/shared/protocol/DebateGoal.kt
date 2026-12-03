package dev.potion.shared.protocol

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject

/** Objetivo de un debate (docs/decisions/0047): guía la conversación y define el formato del resultado. */
@Serializable
sealed interface DebateGoal {
    @Serializable @SerialName("choose") data class Choose(val question: String, val options: List<String>) : DebateGoal
    @Serializable @SerialName("decision") data class Decision(val question: String) : DebateGoal
    @Serializable @SerialName("cards") data class Cards(val question: String) : DebateGoal
    @Serializable @SerialName("risks") data class Risks(val question: String) : DebateGoal
    /** Solo para leer debates anteriores a 0047: sin resultado. */
    @Serializable @SerialName("free") data object Free : DebateGoal
}

/** La pregunta del objetivo (null en los debates libres antiguos). */
val DebateGoal.question: String?
    get() = when (this) {
        is DebateGoal.Choose -> question
        is DebateGoal.Decision -> question
        is DebateGoal.Cards -> question
        is DebateGoal.Risks -> question
        DebateGoal.Free -> null
    }

@Serializable data class RejectedOption(val option: String, val why: String)
@Serializable data class ChooseDraft(val winner: Int, val reasons: List<String>, val rejected: List<RejectedOption>)
@Serializable data class DecisionDraft(val title: String, val context: String, val decision: String, val consequences: List<String>)
@Serializable data class DraftCard(val title: String, val body: String)
@Serializable data class CardsDraft(val cards: List<DraftCard>)

@Serializable
enum class RiskSeverity { @SerialName("low") Low, @SerialName("medium") Medium, @SerialName("high") High }

@Serializable data class RiskItem(val risk: String, val severity: RiskSeverity, val mitigation: String)
@Serializable data class RisksDraft(val items: List<RiskItem>, val openQuestions: List<String>)

@Serializable
enum class DebateOutcomeStatus {
    @SerialName("drafting") Drafting, @SerialName("proposed") Proposed, @SerialName("approved") Approved,
    @SerialName("discarded") Discarded, @SerialName("failed") Failed,
}

/** Qué dejó el resultado al aprobarse: la ruta de la decisión, las tarjetas creadas o «guardado en el debate». */
@Serializable data class DebateOutcomeApplied(val path: String? = null, val cardIds: List<String>? = null, val saved: Boolean? = null)

/**
 * El resultado que redacta el moderador al cerrar. [draft] llega sin tipo (su forma depende del objetivo):
 * se lee con `DebateOutcomeDrafts` en el cliente.
 */
@Serializable
data class DebateOutcome(
    val status: DebateOutcomeStatus,
    val draft: JsonObject? = null,
    val raw: String? = null,
    val error: String? = null,
    val applied: DebateOutcomeApplied? = null,
    val moderatorId: String,
    val updatedAt: Long,
)

@Serializable data class DebateOutcomeUpdatePayload(val debateId: String, val draft: JsonObject)
@Serializable data class DebateOutcomeResolvePayload(val debateId: String, val decision: String)
@Serializable data class DebateIdPayload(val debateId: String)
