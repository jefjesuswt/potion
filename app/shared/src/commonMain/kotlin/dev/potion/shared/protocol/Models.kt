package dev.potion.shared.protocol

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// Espejo de hub/src/protocol/hub-messages.ts y session-event.ts. Fuente de verdad: los esquemas zod del hub.
// El test de contrato (ProtocolFixturesTest) decodifica protocol/examples con estas clases.

@Serializable
enum class SessionState {
    @SerialName("queued") Queued,
    @SerialName("starting") Starting,
    @SerialName("idle") Idle,
    @SerialName("running") Running,
    @SerialName("waiting_permission") WaitingPermission,
    @SerialName("stopped") Stopped,
    @SerialName("error") Error,
    ;

    /** El agente está ocupado: el compositor ofrece "detener" y los mensajes nuevos hacen steer. */
    val isBusy: Boolean get() = this == Running || this == WaitingPermission || this == Starting

    /** Se puede seguir escribiendo en la sesión. */
    val isLive: Boolean get() = this != Stopped && this != Error
}

@Serializable
data class PersonaSummary(
    val id: String,
    val name: String,
    val role: String,
    val model: String,
    val color: String? = null,
    /** Forma de su mascota; null = la de su rol. */
    val shape: String? = null,
    /** Ajustes por defecto de sus sesiones nuevas. */
    val effort: EffortLevel? = null,
    val permissionMode: PermissionMode = PermissionMode.Default,
    /** Qué runtime la ejecuta: decide modelos, modos y cuota de sus sesiones. */
    val runtime: String = CLAUDE,
    val memoryChars: Int? = null,
) {
    val defaultSettings: SessionSettings get() = SessionSettings(model, effort, permissionMode)
}

/** Esfuerzo de razonamiento (Agent SDK). */
@Serializable
enum class EffortLevel {
    // None y Minimal solo los tienen modelos de opencode (sus variantes); los de Claude van de Low a Max.
    @SerialName("none") None, @SerialName("minimal") Minimal,
    @SerialName("low") Low, @SerialName("medium") Medium, @SerialName("high") High,
    @SerialName("xhigh") XHigh, @SerialName("max") Max,
}

/** Tope de MEMORY.md de cada persona y de USER.md (el perfil del usuario que comparten todas). */
const val MEMORY_MAX = 2200
const val USER_MAX = 1375

/** USER.md: quién es el usuario, sus preferencias y hábitos. */
@Serializable
data class UserProfile(val text: String)

/** Herramientas que una persona tiene permitidas o negadas (patrones de Claude Code). */
@Serializable
data class PersonaTools(val allow: List<String> = emptyList(), val deny: List<String> = emptyList())

/** Todo lo editable de una persona: su persona.yaml, su soul.md y su memoria (MEMORY.md). */
@Serializable
data class PersonaProfile(
    val id: String,
    val name: String,
    val role: String,
    val runtime: String = CLAUDE,
    val model: String,
    val agent: String? = null,
    val effort: EffortLevel? = null,
    val permissionMode: PermissionMode = PermissionMode.Default,
    val tools: PersonaTools = PersonaTools(),
    val maxTurns: Int = 60,
    val color: String? = null,
    val shape: String? = null,
    val reflect: Boolean = false,
    val soul: String = "",
    val memory: String = "",
)

/** Modo de permisos. La app ofrece Auto, Plan y Manual (= default). */
@Serializable
enum class PermissionMode {
    @SerialName("default") Default, @SerialName("acceptEdits") AcceptEdits, @SerialName("plan") Plan,
    @SerialName("dontAsk") DontAsk, @SerialName("auto") Auto,
}

/** Cómo trabaja una sesión: modelo, esfuerzo (null = el del modelo) y modo de permisos. */
@Serializable
data class SessionSettings(val model: String, val effort: EffortLevel?, val permissionMode: PermissionMode)

/** Un comando de barra del harness de la persona: incluido (/compact), un .md de commands o una skill. */
@Serializable
data class SlashCommand(val name: String, val description: String = "", val source: String = "command")

/** Un modelo elegible, los niveles de esfuerzo que admite (vacío: no admite esfuerzo) y su runtime. */
@Serializable
data class ModelOption(val value: String, val displayName: String, val efforts: List<EffortLevel> = emptyList(), val runtime: String = CLAUDE)

/** Runtimes conocidos. Cada uno tiene su propio límite de concurrencia y catálogo de modelos. */
const val CLAUDE = "claude"
const val OPENCODE = "opencode"
const val AGY = "agy"

/** Uso de un runtime en una ventana: tokens (entrada + salida) y coste. */
@Serializable
data class UsageWindow(val tokens: Long = 0, val costUsd: Double = 0.0)

/** Lo usado con un runtime sin cuota propia (opencode) en las últimas 5 h y 7 días: sin límites, solo consumo. */
@Serializable
data class RuntimeUsage(val fiveHour: UsageWindow, val sevenDay: UsageWindow)

@Serializable
enum class SessionKind {
    @SerialName("persona") Persona,
    @SerialName("loose") Loose,
}

/** Valor por defecto de [SessionSummary.environment] cuando falta en el JSON (null ya significa «sin carpeta»). */
const val ENVIRONMENT_ABSENT = "\u0000absent"

/** Quién abrió una sesión: tú, otro agente o el propio hub (revisión, arena, debate, rutina). */
enum class SessionStarter(val wire: String) {
    You("you"), Agent("agent"), Review("review"), Arena("arena"), Debate("debate"), Routine("routine");

    companion object {
        fun fromWire(value: String?): SessionStarter? = entries.firstOrNull { it.wire == value }
    }
}

@Serializable
data class SessionSummary(
    val id: String,
    val personaId: String,
    val projectDir: String,
    val title: String,
    val state: SessionState,
    val parentSessionId: String? = null,
    /** El último mensaje (tuyo o del agente), para la lista de conversaciones. */
    val preview: String? = null,
    val model: String = "",
    val effort: EffortLevel? = null,
    val permissionMode: PermissionMode = PermissionMode.Default,
    val createdAt: Long,
    val updatedAt: Long,
    /** "persona" (por defecto) o "loose" (sesión suelta sin persona). */
    val kind: SessionKind? = null,
    /** Runtime de la sesión ("claude", "opencode", "agy"). */
    val runtime: String? = null,
    /** Máquina donde corre la sesión; null = la del hub. */
    val nodeId: String? = null,
    /**
     * Proyecto de la sesión (docs/features/selector-environment.md); null = chat sin carpeta.
     * [ENVIRONMENT_ABSENT] = el hub no lo manda (anterior a 0.39.0): usa [environmentKey].
     */
    val environment: String? = ENVIRONMENT_ABSENT,
    /** Quién abrió la sesión (docs/features/chats-de-agentes.md); texto para que un valor nuevo no rompa la lista. Usa [starter]. */
    val startedBy: String? = null,
) {
    /** Quién la abrió; sin el campo (hub anterior a 0.41.0): un agente si tiene sesión padre, si no tú. */
    val starter: SessionStarter get() = SessionStarter.fromWire(startedBy) ?: if (parentSessionId != null) SessionStarter.Agent else SessionStarter.You
    /** Es uno de tus chats; si no, es una tarea de agente. */
    val isMine: Boolean get() = starter == SessionStarter.You
    /** El environment de verdad: el del hub o, si es un hub antiguo, [projectDir]. null = «No environment». */
    val environmentKey: String? get() = if (environment == ENVIRONMENT_ABSENT) projectDir else environment
    val settings: SessionSettings get() = SessionSettings(model, effort, permissionMode)
    val isLoose: Boolean get() = kind == SessionKind.Loose || personaId.startsWith("loose-")
    val effectiveRuntime: String? get() = runtime ?: personaId.removePrefix("loose-").takeIf { personaId.startsWith("loose-") }
}

@Serializable
data class PermissionRequest(
    val requestId: String,
    val sessionId: String,
    val personaId: String,
    val toolName: String,
    val displayName: String? = null,
    val description: String? = null,
    val inputSummary: String,
    val blockedPath: String? = null,
    val decisionReason: String? = null,
    val defaultToNo: Boolean = false,
    val canRemember: Boolean,
    /** Blast radius: qué se perdería si se permite (docs/features/blast-radius.md). */
    val impact: String? = null,
    val createdAt: Long,
)

@Serializable
data class QuotaWindow(val utilization: Double, val resetsAt: Long? = null)

@Serializable
data class Quota(
    val status: String,
    val fiveHour: QuotaWindow? = null,
    val sevenDay: QuotaWindow? = null,
    val updatedAt: Long,
)

@Serializable
data class Usage(
    val inputTokens: Long,
    val outputTokens: Long,
    val cacheReadTokens: Long,
    val cacheCreationTokens: Long,
)

@Serializable
enum class SendMode {
    /** Entra en el turno en curso (o abre uno si la sesión está libre). */
    @SerialName("steer") Steer,
    /** Espera al final del turno. */
    @SerialName("queue") Queue,
}

@Serializable
enum class PermissionDecision { @SerialName("allow") Allow, @SerialName("deny") Deny }

@Serializable
enum class PermissionResolution { @SerialName("allow") Allow, @SerialName("deny") Deny, @SerialName("expired") Expired }

@Serializable
enum class NoticeLevel { @SerialName("info") Info, @SerialName("warning") Warning, @SerialName("error") Error }

@Serializable
data class FolderEntry(val name: String, val path: String, val isGit: Boolean)

@Serializable
data class FolderListing(val path: String, val parent: String? = null, val home: String, val entries: List<FolderEntry>)

@Serializable
data class GithubRepo(val nameWithOwner: String, val description: String = "", val isPrivate: Boolean, val updatedAt: String) {
    val name: String get() = nameWithOwner.substringAfter('/')
}

@Serializable
data class ClonedRepo(val path: String)

/** Un archivo cambiado en la carpeta de una sesión (git). `status`: "M", "A", "D", "R" o "??" (nuevo). */
@Serializable
data class ChangedFile(val path: String, val status: String, val added: Int, val removed: Int)

@Serializable
data class WorkspaceChanges(
    val projectDir: String,
    val isGit: Boolean,
    val branch: String? = null,
    val files: List<ChangedFile> = emptyList(),
    val worktree: Boolean? = null,
    /** Sesión de solo chat (carpeta de chats del hub): «No environment». Lo manda el hub desde el protocolo 0.26. */
    val chat: Boolean? = null,
)

@Serializable
data class FileDiff(val path: String, val diff: String)

/** Un recuerdo del índice de memoria de una persona. */
@Serializable
data class MemoryNote(val title: String, val file: String, val hook: String = "")

/** Qué mira el chequeo de salud de un repo (`fs.health`). */
@Serializable
enum class HealthCheckId {
    @SerialName("harness") Harness, @SerialName("lint") Lint, @SerialName("tests") Tests,
    @SerialName("featureMap") FeatureMap, @SerialName("ci") Ci,
}

/** Un punto del chequeo: si está y dónde, o qué falta. */
@Serializable
data class HealthCheck(val id: HealthCheckId, val label: String, val ok: Boolean, val detail: String)

/** Lo que un repo tiene para verificarse solo (harness, linter, tests, feature maps, CI) y su stack. */
@Serializable
data class RepoHealth(val dir: String, val stack: List<String>, val checks: List<HealthCheck>)
