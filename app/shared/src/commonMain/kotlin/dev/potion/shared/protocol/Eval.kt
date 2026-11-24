package dev.potion.shared.protocol

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Resultado de la ejecución aislada de una variante en un eval. */
@Serializable
enum class EvalOutcome {
    @SerialName("success") Success,
    @SerialName("error") Error,
    @SerialName("interrupted") Interrupted,
    @SerialName("timeout") Timeout,
}

@Serializable data class SoulVariant(val label: String, val soul: String)

@Serializable data class VariantScore(
    val label: String,
    val score: Double,
    val reason: String,
    val output: String,
    val outcome: EvalOutcome,
)

@Serializable data class EvalResult(
    val id: String,
    val createdAt: Long,
    val basePersonaId: String? = null,
    val judgePersonaId: String? = null,
    val task: String,
    val rubric: String,
    val scores: List<VariantScore>,
    val winner: String,
    val blindMapping: Map<String, String> = emptyMap(),
    val judgeRaw: String = "",
)

@Serializable data class EvalRunPayload(
    val task: String,
    val files: Map<String, String>? = null,
    val basePersonaId: String,
    val variants: List<SoulVariant>,
    val judgePersonaId: String,
    val rubric: String,
)

@Serializable data class EvalsListPayload(val personaId: String? = null)
