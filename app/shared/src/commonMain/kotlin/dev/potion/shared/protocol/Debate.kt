package dev.potion.shared.protocol

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Un turno del debate: lo que dijo una persona, o que pasó. */
@Serializable
data class DebateTurn(val personaId: String, val round: Int, val text: String, val passed: Boolean, val at: Long)

/** Por qué se cerró un debate (hub/src/protocol/debate.ts). */
@Serializable
enum class DebateEnd {
    @SerialName("others_passed") OthersPassed, @SerialName("all_passed") AllPassed, @SerialName("coordinator") Coordinator,
    @SerialName("max_turns") MaxTurns, @SerialName("user") User, @SerialName("error") Error,
}

@Serializable
enum class DebateStatus { @SerialName("running") Running, @SerialName("closed") Closed }

/** Un debate en grupo: las personas hablan por rondas, una cada vez, y cada una puede pasar. */
@Serializable
data class Debate(
    val id: String,
    val topic: String,
    val personaIds: List<String>,
    val maxTurns: Int,
    val sessionIds: Map<String, String>,
    val turns: List<DebateTurn>,
    val round: Int,
    val speaking: String? = null,
    val status: DebateStatus,
    val endedBy: DebateEnd? = null,
    val createdAt: Long,
    val updatedAt: Long,
)

@Serializable data class DebateStartPayload(val topic: String, val personaIds: List<String>, val maxTurns: Int, val projectDir: String? = null)
@Serializable data class DebateClosePayload(val debateId: String)

/** Tope de turnos que acepta el hub. */
const val DEBATE_MAX_TURNS = 100
