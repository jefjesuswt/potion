package dev.potion.shared.protocol

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Runtimes que soportan sesiones sueltas (sin persona). Espejo de hub/src/protocol/loose.ts. */
@Serializable
enum class LooseRuntime(val wire: String) {
    @SerialName("claude") Claude("claude"),
    @SerialName("opencode") Opencode("opencode"),
    @SerialName("agy") Agy("agy"),
    ;

    /** Persona implícita del hub para `session.start`. */
    val personaId: String get() = "loose-$wire"

    companion object {
        fun fromWire(value: String?): LooseRuntime? = entries.firstOrNull { it.wire == value }
    }
}

/** Una conversación existente en un runtime local, descubierta en solo lectura. */
@Serializable
data class LooseSession(
    val runtime: LooseRuntime,
    val id: String,
    /** Título, primer mensaje o vista previa de la conversación. */
    val title: String,
    val projectDir: String,
    val gitBranch: String? = null,
    val updatedAt: Long,
    val createdAt: Long? = null,
    /** Claude y opencode pueden copiar (fork); agy solo continúa en el sitio. */
    val canFork: Boolean,
    /** true cuando el runtime indica que la conversación sigue activa (agy: not_fully_idle). */
    val inUse: Boolean? = null,
    /** Máquina de la sesión; null = la del hub. */
    val nodeId: String? = null,
)

@Serializable
enum class LooseMessageRole {
    @SerialName("user") User,
    @SerialName("assistant") Assistant,
    @SerialName("system") System,
}

/** Mensaje simplificado del historial de una sesión suelta (para leer sin continuar). */
@Serializable
data class LooseHistoryMessage(
    val role: LooseMessageRole,
    val text: String,
    val at: Long? = null,
)

@Serializable
data class LooseHistory(
    val messages: List<LooseHistoryMessage>,
    /** true cuando el runtime solo puede devolver una vista previa (agy), no el historial completo. */
    val partial: Boolean? = null,
)

/** Un runtime con sesiones sueltas instalado en el hub, y dónde mira para encontrarlas. */
@Serializable
data class LooseRuntimeInfo(
    val runtime: LooseRuntime,
    /** «Claude Code», «opencode», «Antigravity». */
    val name: String,
    val canFork: Boolean,
    /** Carpetas o archivos que se miran al listar. */
    val searched: List<String>,
    /** Máquina donde está instalado; null = la del hub. */
    val nodeId: String? = null,
)

@Serializable
enum class LooseContinueMode {
    @SerialName("fork") Fork,
    @SerialName("here") Here,
}

@Serializable
data class LooseListPayload(
    val runtime: LooseRuntime? = null,
    val limit: Int? = null,
)

@Serializable
data class LooseHistoryPayload(
    val runtime: LooseRuntime,
    val id: String,
    val limit: Int? = null,
    val offset: Int? = null,
    val nodeId: String? = null,
)

@Serializable
data class LooseContinuePayload(
    val runtime: LooseRuntime,
    val id: String,
    val mode: LooseContinueMode,
    val text: String? = null,
    val nodeId: String? = null,
)
