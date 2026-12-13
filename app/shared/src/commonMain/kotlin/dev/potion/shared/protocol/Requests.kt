package dev.potion.shared.protocol

import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.nullable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * Un mensaje app → hub con el tipo de su payload (P) y de su `ack.result` (R).
 * Es el espejo de ClientMessages + ClientResponses del hub: mantener un mensaje aquí obliga a
 * declarar las dos mitades del contrato a la vez.
 */
class Request<P, R>(
    val type: String,
    val payload: KSerializer<P>,
    val result: KSerializer<R>,
)

/** Respuesta sin contenido (`ack.result` es null). */
object Empty

private object EmptySerializer : KSerializer<Empty> {
    private val delegate = JsonElement.serializer()
    override val descriptor = delegate.descriptor
    override fun serialize(encoder: kotlinx.serialization.encoding.Encoder, value: Empty) = delegate.serialize(encoder, JsonNull)
    override fun deserialize(decoder: kotlinx.serialization.encoding.Decoder): Empty {
        delegate.deserialize(decoder)
        return Empty
    }
}

@Serializable data class Hello(val token: String, val lastSeq: Long? = null, val client: String? = null)
@Serializable data class Presence(val foreground: Boolean)
@Serializable data class SessionsListPayload(val personaId: String? = null)
/** Sin [projectDir], la sesión es de solo chatear (el hub la pone en ~/.potion/chats). */
@Serializable data class SessionStartPayload(
    val personaId: String,
    val projectDir: String? = null,
    val title: String? = null,
    val text: String? = null,
    val model: String? = null,
    val effort: EffortLevel? = null,
    val permissionMode: PermissionMode? = null,
    /** Máquina donde arrancar la sesión; null = la del hub. */
    val nodeId: String? = null,
    /** Ids de `POST /attachments` ya subidos (docs/decisions/0051, §4). */
    val attachments: List<String> = emptyList(),
    /** UUID que el compositor crea al abrirse, para adjuntar antes de que exista la sesión. */
    val draftId: String? = null,
)
@Serializable data class SessionSendPayload(val sessionId: String, val text: String, val mode: SendMode, val attachments: List<String> = emptyList())
@Serializable data class SessionInterruptPayload(val sessionId: String, val text: String? = null)
@Serializable data class SessionStopPayload(val sessionId: String)
@Serializable data class SessionHistoryPayload(val sessionId: String, val afterSeq: Long? = null, val limit: Int? = null)
@Serializable data class SessionIdPayload(val sessionId: String)
@Serializable data class SessionDiffPayload(val sessionId: String, val path: String)
@Serializable data class PersonaIdPayload(val personaId: String)
@Serializable data class PersonaSavePayload(val profile: PersonaProfile, val create: Boolean)
@Serializable data class RuntimeUsagePayload(val runtime: String)
@Serializable data class RuntimeCommandsPayload(val runtime: String, val projectDir: String, val nodeId: String? = null)
@Serializable data class FsListPayload(val path: String? = null, val showHidden: Boolean? = null, val nodeId: String? = null)
@Serializable data class CardRerunGatePayload(val cardId: String, val gate: String)
@Serializable data class EvidenceAttachPayload(val cardId: String, val path: String, val kind: EvidenceKind)
@Serializable data class FsFilesPayload(val dir: String, val query: String = "", val limit: Int = 30, val nodeId: String? = null)
@Serializable data class FileMatches(val files: List<String>)
@Serializable data class FsHealthPayload(val dir: String, val nodeId: String? = null)
@Serializable data class GithubClonePayload(val repo: String, val parentDir: String)
@Serializable data class PermissionRespondPayload(val requestId: String, val decision: PermissionDecision, val message: String? = null, val remember: Boolean? = null)

object Requests {
    private val none = JsonObject.serializer()

    val Hello = Request("hello", dev.potion.shared.protocol.Hello.serializer(), EmptySerializer)
    val PushTest = Request("push.test", none, EmptySerializer)
    val PushStatus = Request("push.status", none, dev.potion.shared.protocol.PushStatus.serializer())
    val ClientPresence = Request("client.presence", Presence.serializer(), EmptySerializer)
    val PersonasList = Request("personas.list", none, ListSerializer(PersonaSummary.serializer()))
    val SessionsList = Request("sessions.list", SessionsListPayload.serializer(), ListSerializer(SessionSummary.serializer()))
    val SessionStart = Request("session.start", SessionStartPayload.serializer(), SessionSummary.serializer())
    val SessionSend = Request("session.send", SessionSendPayload.serializer(), EmptySerializer)
    val SessionInterrupt = Request("session.interrupt", SessionInterruptPayload.serializer(), EmptySerializer)
    val SessionStop = Request("session.stop", SessionStopPayload.serializer(), EmptySerializer)
    val SessionHistory = Request("session.history", SessionHistoryPayload.serializer(), ListSerializer(SessionEventEnvelope.serializer()))
    val PermissionsList = Request("permissions.list", none, ListSerializer(PermissionRequest.serializer()))
    val PermissionRespond = Request("permission.respond", PermissionRespondPayload.serializer(), EmptySerializer)

    /**
     * El payload se arma a mano (ver [sessionConfigurePayload]): `effort: null` significa "el del modelo"
     * y tiene que viajar, mientras que ProtocolJson omite los nulos.
     */
    val SessionConfigure = Request("session.configure", JsonObject.serializer(), SessionSummary.serializer())
    val SessionCommands = Request("session.commands", SessionIdPayload.serializer(), ListSerializer(SlashCommand.serializer()))
    val ModelsList = Request("models.list", none, ListSerializer(ModelOption.serializer()))
    val RuntimeCommands = Request("runtime.commands", RuntimeCommandsPayload.serializer(), ListSerializer(SlashCommand.serializer()))
    val RuntimeUsageGet = Request("runtime.usage", RuntimeUsagePayload.serializer(), RuntimeUsage.serializer().nullable)
    val SessionChanges = Request("session.changes", SessionIdPayload.serializer(), WorkspaceChanges.serializer())
    val SessionDiff = Request("session.diff", SessionDiffPayload.serializer(), FileDiff.serializer())
    val PersonaMemory = Request("persona.memory", PersonaIdPayload.serializer(), ListSerializer(MemoryNote.serializer()))
    val PersonaGet = Request("persona.get", PersonaIdPayload.serializer(), PersonaProfile.serializer())
    val PersonaSave = Request("persona.save", PersonaSavePayload.serializer(), PersonaSummary.serializer())
    val DebatesList = Request("debates.list", none, ListSerializer(Debate.serializer()))
    val DebateStart = Request("debate.start", DebateStartPayload.serializer(), Debate.serializer())
    val DebateClose = Request("debate.close", DebateClosePayload.serializer(), Debate.serializer())
    val DebateSteer = Request("debate.steer", DebateSteerPayload.serializer(), Debate.serializer())
    val DebateOutcomeUpdate = Request("debate.outcome.update", DebateOutcomeUpdatePayload.serializer(), Debate.serializer())
    val DebateOutcomeResolve = Request("debate.outcome.resolve", DebateOutcomeResolvePayload.serializer(), Debate.serializer())
    val DebateOutcomeRedraft = Request("debate.outcome.redraft", DebateIdPayload.serializer(), Debate.serializer())
    val UserGet = Request("user.get", none, UserProfile.serializer())
    val UserSave = Request("user.save", UserProfile.serializer(), EmptySerializer)
    val FsList = Request("fs.list", FsListPayload.serializer(), FolderListing.serializer())
    val FsHealth = Request("fs.health", FsHealthPayload.serializer(), RepoHealth.serializer())
    val FsFiles = Request("fs.files", FsFilesPayload.serializer(), FileMatches.serializer())
    val GithubRepos = Request("github.repos", none, ListSerializer(GithubRepo.serializer()))
    val GithubClone = Request("github.clone", GithubClonePayload.serializer(), ClonedRepo.serializer())
    val BoardGet = Request("board.get", BoardGetPayload.serializer(), ListSerializer(Card.serializer()))
    val BoardArchived = Request("board.archived", BoardArchivedPayload.serializer(), ListSerializer(Card.serializer()))
    val CardArchive = Request("card.archive", CardArchivePayload.serializer(), Card.serializer())
    val CardUnarchive = Request("card.unarchive", CardArchivePayload.serializer(), Card.serializer())
    val CardCreate = Request("card.create", CardCreatePayload.serializer(), Card.serializer())
    val CardMove = Request("card.move", CardMovePayload.serializer(), Card.serializer())
    val CardComment = Request("card.comment", CardCommentPayload.serializer(), Card.serializer())
    val CardRerunGate = Request("card.rerunGate", CardRerunGatePayload.serializer(), Card.serializer())
    val EvidenceAttach = Request("evidence.attach", EvidenceAttachPayload.serializer(), Card.serializer())
    val VerdictSubmit = Request("verdict.submit", VerdictSubmitPayload.serializer(), Card.serializer())
    val CardArenaStart = Request("card.arena.start", CardArenaStartPayload.serializer(), Card.serializer())
    val CardArenaPromote = Request("card.arena.promote", CardArenaPromotePayload.serializer(), Card.serializer())
    val CardArenaDiscard = Request("card.arena.discard", CardArenaDiscardPayload.serializer(), Card.serializer())
    val CardReview = Request("card.review", CardReviewPayload.serializer(), SessionSummary.serializer())
    val EvidenceLink = Request("evidence.link", EvidenceLinkPayload.serializer(), dev.potion.shared.protocol.EvidenceLink.serializer())
    val PairingInfo = Request("pairing.info", none, dev.potion.shared.data.PairingInfo.serializer())
    val TerminalOpen = Request("terminal.open", TerminalOpenPayload.serializer(), TerminalInfo.serializer())
    val TerminalInput = Request("terminal.input", TerminalInputPayload.serializer(), EmptySerializer)
    val TerminalResize = Request("terminal.resize", TerminalResizePayload.serializer(), EmptySerializer)
    val TerminalClose = Request("terminal.close", TerminalIdPayload.serializer(), EmptySerializer)
    val BrowserOpen = Request("browser.open", BrowserOpenPayload.serializer(), BrowserState.serializer())
    val BrowserWatch = Request("browser.watch", BrowserWatchPayload.serializer(), EmptySerializer)
    val BrowserUnwatch = Request("browser.unwatch", BrowserProjectPayload.serializer(), EmptySerializer)
    val BrowserNavigate = Request("browser.navigate", BrowserNavigatePayload.serializer(), EmptySerializer)
    val BrowserHistory = Request("browser.history", BrowserHistoryPayload.serializer(), EmptySerializer)
    val BrowserSelectTab = Request("browser.selectTab", BrowserSelectTabPayload.serializer(), EmptySerializer)
    val BrowserMouse = Request("browser.mouse", BrowserMousePayload.serializer(), EmptySerializer)
    val BrowserKey = Request("browser.key", BrowserKeyPayload.serializer(), EmptySerializer)
    val ArtifactsList = Request("artifacts.list", BrowserProjectPayload.serializer(), ListSerializer(Artifact.serializer()))
    val ArtifactOpen = Request("artifact.open", ArtifactOpenPayload.serializer(), BrowserState.serializer())
    val ArtifactView = Request("artifact.view", ArtifactOpenPayload.serializer(), BrowserState.serializer())
    val ArtifactLinkReq = Request("artifact.link", ArtifactLinkPayload.serializer(), ArtifactLink.serializer())
    val ArtifactThumbnailReq = Request("artifact.thumbnail", ArtifactRefPayload.serializer(), ArtifactThumbnail.serializer().nullable)
    val TasksList = Request("tasks.list", none, ListSerializer(BackgroundTask.serializer()))
    val TaskOutputGet = Request("task.output", TaskOutputPayload.serializer(), TaskOutput.serializer().nullable)
    val TaskStop = Request("task.stop", TaskOutputPayload.serializer(), BackgroundTask.serializer())
    val EvalsRun = Request("evals.run", EvalRunPayload.serializer(), EvalResult.serializer())
    val EvalsList = Request("evals.list", EvalsListPayload.serializer(), ListSerializer(EvalResult.serializer()))
    val RoutinesList = Request("routines.list", RoutinesListPayload.serializer(), ListSerializer(Routine.serializer()))
    val RoutineSave = Request("routine.save", RoutineSavePayload.serializer(), Routine.serializer())
    val RoutineDelete = Request("routine.delete", RoutineIdPayload.serializer(), EmptySerializer)
    val RoutineRunNow = Request("routine.run", RoutineIdPayload.serializer(), RoutineRun.serializer())
    val RoutineRuns = Request("routine.runs", RoutineRunsPayload.serializer(), ListSerializer(RoutineRun.serializer()))
    val MemoryProposalsList = Request("memory.proposals.list", MemoryProposalsListPayload.serializer(), ListSerializer(MemoryProposal.serializer()))
    val MemoryProposalResolve = Request("memory.proposal.resolve", MemoryProposalResolvePayload.serializer(), MemoryProposal.serializer())
    val MemoryReflect = Request("memory.reflect", MemoryReflectPayload.serializer(), ListSerializer(MemoryProposal.serializer()))
    val PlansList = Request("plans.list", PlansListPayload.serializer(), ListSerializer(PlanReview.serializer()))
    val PlanVersionGet = Request("plan.version", PlanVersionPayload.serializer(), PlanVersion.serializer())
    val PlanComment = Request("plan.comment", PlanCommentPayload.serializer(), PlanReview.serializer())
    val PlanCommentDelete = Request("plan.comment.delete", PlanCommentDeletePayload.serializer(), PlanReview.serializer())
    val PlanEdit = Request("plan.edit", PlanEditPayload.serializer(), PlanReview.serializer())
    val PlanApprove = Request("plan.approve", PlanIdPayload.serializer(), PlanReview.serializer())
    val PlanRequestChanges = Request("plan.requestChanges", PlanRequestChangesPayload.serializer(), PlanReview.serializer())
    val QuestionsList = Request("questions.list", QuestionsListPayload.serializer(), ListSerializer(QuestionSet.serializer()))
    val QuestionsAnswer = Request("questions.answer", QuestionsAnswerPayload.serializer(), QuestionSet.serializer())
    val LooseRuntimes = Request("loose.runtimes", none, ListSerializer(LooseRuntimeInfo.serializer()))
    val LooseList = Request("loose.list", LooseListPayload.serializer(), ListSerializer(LooseSession.serializer()))
    val LooseHistory = Request("loose.history", LooseHistoryPayload.serializer(), dev.potion.shared.protocol.LooseHistory.serializer())
    val LooseContinue = Request("loose.continue", LooseContinuePayload.serializer(), SessionSummary.serializer())
    val SearchStatus = Request("search.status", none, dev.potion.shared.protocol.SearchStatus.serializer())
    val SearchControl = Request("search.control", SearchControlPayload.serializer(), dev.potion.shared.protocol.SearchStatus.serializer())
    val HubShutdown = Request("hub.shutdown", none, EmptySerializer)
    val DeployStatus = Request("deploy.status", none, DeployInfo.serializer())
    val DeployCheck = Request("deploy.check", none, DeployInfo.serializer())
    val DeployStart = Request("deploy.start", DeployStartPayload.serializer(), DeployStarted.serializer())
    val NodesList = Request("nodes.list", none, ListSerializer(NodeSummary.serializer()))
    val NodePairCreate = Request("node.pair.create", none, NodePairInfo.serializer())
    val NodeRemove = Request("node.remove", NodeRemovePayload.serializer(), EmptySerializer)
    val SessionCrew = Request("session.crew", SessionIdPayload.serializer(), dev.potion.shared.protocol.SessionCrew.serializer())

    val NoPayload: JsonObject = JsonObject(emptyMap())
}

/** Payload de `session.configure` con todos los ajustes, incluido `effort: null` explícito. */
fun sessionConfigurePayload(sessionId: String, s: SessionSettings): JsonObject = buildJsonObject {
    put("sessionId", sessionId)
    put("model", s.model)
    put("effort", s.effort?.let { ProtocolJson.encodeToJsonElement(EffortLevel.serializer(), it) } ?: JsonNull)
    put("permissionMode", ProtocolJson.encodeToJsonElement(PermissionMode.serializer(), s.permissionMode))
}
