package dev.potion.shared.protocol

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.decodeFromJsonElement

/** Configuración JSON del protocolo: tolera campos nuevos del hub (compatibilidad hacia delante). */
val ProtocolJson: Json = Json {
    ignoreUnknownKeys = true
    classDiscriminator = "kind"
    explicitNulls = false
    encodeDefaults = true
}

@Serializable
internal data class RawHubEnvelope(val type: String, val ts: Long = 0, val payload: JsonElement = JsonNull)

@Serializable
internal data class RawClientEnvelope(val type: String, val id: String, val payload: JsonElement)

/** Mensajes hub → app (hub/src/protocol/hub-messages.ts). */
sealed interface HubMessage {
    @Serializable data class Welcome(
        val hubVersion: String,
        val lastSeq: Long,
        val quota: Quota? = null,
        val potionVersion: String? = null,
        /** Versión del protocolo; ausente en hubs viejos. */
        val protocolVersion: String? = null,
        /** Lo que este hub sabe hacer (`voice`, `attachments`); ausente en hubs viejos: la UI oculta lo que falte. */
        val capabilities: List<String> = emptyList(),
    ) : HubMessage
    @Serializable data class Ack(val replyTo: String, val result: JsonElement = JsonNull) : HubMessage
    @Serializable data class Error(val replyTo: String? = null, val code: String, val message: String) : HubMessage
    data class Event(val envelope: SessionEventEnvelope) : HubMessage
    /** [title]: la sesión cambió de título (el generado tras su primer turno). */
    /** [settings]: viene cuando cambian el modelo, el esfuerzo o el modo (p. ej. al aprobar un plan, que sale del modo plan). */
    @Serializable data class Status(val sessionId: String, val state: SessionState, val title: String? = null, val settings: SessionSettings? = null) : HubMessage
    data class PermissionRequested(val request: PermissionRequest) : HubMessage
    @Serializable data class PermissionResolved(val requestId: String, val decision: PermissionResolution) : HubMessage
    data class QuotaChanged(val quota: Quota) : HubMessage
    @Serializable data class Notice(val level: NoticeLevel, val message: String) : HubMessage
    /** Una tarjeta del tablero se creó o cambió. */
    data class BoardChanged(val card: Card) : HubMessage
    /** Un debate cambió: habló o pasó alguien, le toca a otro, o se cerró. */
    data class DebateChanged(val debate: Debate) : HubMessage
    /** Salida de una shell abierta con terminal.open. */
    @Serializable data class TerminalOutput(val terminalId: String, val data: String) : HubMessage
    /** La shell terminó. */
    @Serializable data class TerminalExit(val terminalId: String, val exitCode: Int? = null) : HubMessage
    /** Una tarea en segundo plano de un agente empezó o cambió de estado. */
    data class TaskChanged(val task: BackgroundTask) : HubMessage
    /** Una rutina se creó, actualizó o terminó una corrida. */
    data class RoutineChanged(val routine: Routine) : HubMessage
    /** Se creó o cambió una persona: la lista entera, como `personas.list`. */
    data class PersonasChanged(val personas: List<PersonaSummary>) : HubMessage
    /** Una máquina (nodo) se emparejó, se quitó, se conectó o se cayó: la lista entera, como `nodes.list`. */
    data class NodesChanged(val nodes: List<NodeSummary>) : HubMessage
    /** Una rutina se borró. */
    @Serializable data class RoutineDeleted(val routineId: String) : HubMessage
    /** Una propuesta de memoria (reflect) se creó o resolvió. */
    data class MemoryProposalChanged(val proposal: MemoryProposal) : HubMessage
    /** Un plan cambió: versión nueva, comentario, edición o decisión (docs/decisions/0040). */
    data class PlanChanged(val plan: PlanReview) : HubMessage
    /** Un set de preguntas del agente se abrió, se respondió o caducó. */
    data class QuestionsChanged(val set: QuestionSet) : HubMessage
    /** El navegador compartido de un proyecto cambió (pestañas, URL, si corre). */
    data class BrowserChanged(val state: BrowserState) : HubMessage
    /** Un fotograma JPEG (base64) de la pestaña activa; ancho y alto en px CSS de la página. */
    @Serializable data class BrowserFrame(val projectDir: String, val targetId: String, val data: String, val width: Double, val height: Double) : HubMessage
    /** Salió una versión nueva de un artefacto. */
    data class ArtifactChanged(val artifact: Artifact) : HubMessage
    /** Cambió el plan o algún subagente de una sesión (`session.crew`): la lista entera. */
    data class SessionCrew(val crew: dev.potion.shared.protocol.SessionCrew) : HubMessage
    /** El hub manda un aviso por el WebSocket (decisión 0052 §9): la app pinta la notificación local. */
    data class PushNotify(val payload: PushPayload) : HubMessage
    /** Se resolvió desde la app: retirar la notificación con este `tag`. */
    data class PushCancel(val tag: String) : HubMessage
    /** Un tipo que esta versión de la app no conoce: se ignora. */
    data class Unknown(val type: String) : HubMessage
}

object HubMessageCodec {
    fun decode(text: String, json: Json = ProtocolJson): HubMessage {
        val raw = json.decodeFromString(RawHubEnvelope.serializer(), text)
        val p = raw.payload
        return when (raw.type) {
            "welcome" -> json.decodeFromJsonElement<HubMessage.Welcome>(p)
            "ack" -> json.decodeFromJsonElement<HubMessage.Ack>(p)
            "error" -> json.decodeFromJsonElement<HubMessage.Error>(p)
            "session.event" -> HubMessage.Event(json.decodeFromJsonElement(p))
            "session.status" -> json.decodeFromJsonElement<HubMessage.Status>(p)
            "permission.requested" -> HubMessage.PermissionRequested(json.decodeFromJsonElement(p))
            "permission.resolved" -> json.decodeFromJsonElement<HubMessage.PermissionResolved>(p)
            "quota" -> HubMessage.QuotaChanged(json.decodeFromJsonElement(p))
            "notice" -> json.decodeFromJsonElement<HubMessage.Notice>(p)
            "board.changed" -> HubMessage.BoardChanged(json.decodeFromJsonElement(p))
            "debate.changed" -> HubMessage.DebateChanged(json.decodeFromJsonElement(p))
            "terminal.output" -> json.decodeFromJsonElement<HubMessage.TerminalOutput>(p)
            "terminal.exit" -> json.decodeFromJsonElement<HubMessage.TerminalExit>(p)
            "task.changed" -> HubMessage.TaskChanged(json.decodeFromJsonElement(p))
            "routine.changed" -> HubMessage.RoutineChanged(json.decodeFromJsonElement(p))
            "personas.changed" -> HubMessage.PersonasChanged(json.decodeFromJsonElement(p))
            "nodes.changed" -> HubMessage.NodesChanged(json.decodeFromJsonElement(p))
            "routine.deleted" -> json.decodeFromJsonElement<HubMessage.RoutineDeleted>(p)
            "memory.proposal.changed" -> HubMessage.MemoryProposalChanged(json.decodeFromJsonElement(p))
            "plan.changed" -> HubMessage.PlanChanged(json.decodeFromJsonElement(p))
            "questions.changed" -> HubMessage.QuestionsChanged(json.decodeFromJsonElement(p))
            "browser.changed" -> HubMessage.BrowserChanged(json.decodeFromJsonElement(p))
            "browser.frame" -> json.decodeFromJsonElement<HubMessage.BrowserFrame>(p)
            "artifact.changed" -> HubMessage.ArtifactChanged(json.decodeFromJsonElement(p))
            "session.crew" -> HubMessage.SessionCrew(json.decodeFromJsonElement(p))
            "push.notify" -> HubMessage.PushNotify(json.decodeFromJsonElement<PushNotifyPayload>(p).payload)
            "push.cancel" -> HubMessage.PushCancel(json.decodeFromJsonElement<PushCancelPayload>(p).tag)
            else -> HubMessage.Unknown(raw.type)
        }
    }

    fun <P> encodeRequest(request: Request<P, *>, id: String, payload: P, json: Json = ProtocolJson): String =
        json.encodeToString(
            RawClientEnvelope.serializer(),
            RawClientEnvelope(request.type, id, json.encodeToJsonElement(request.payload, payload)),
        )
}
