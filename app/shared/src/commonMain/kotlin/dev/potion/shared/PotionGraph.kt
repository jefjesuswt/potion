package dev.potion.shared

import dev.potion.shared.data.SessionActivityStore
import dev.potion.shared.client.HubClient
import dev.potion.shared.client.HubEndpoint
import dev.potion.shared.client.SeqStore
import dev.potion.shared.data.ArtifactRepository
import dev.potion.shared.data.AttachmentRepository
import dev.potion.shared.data.KtorAttachmentHttp
import dev.potion.shared.data.DeployRepository
import dev.potion.shared.data.SearchServiceRepository
import dev.potion.shared.data.NodeRepository
import dev.potion.shared.data.BoardRepository
import dev.potion.shared.data.BrowserRepository
import dev.potion.shared.data.CrewRepository
import dev.potion.shared.data.DebateRepository
import dev.potion.shared.data.EnvironmentRepository
import dev.potion.shared.data.EvidenceRepository
import dev.potion.shared.data.LooseSessionRepository
import dev.potion.shared.data.MemoryProposalRepository
import dev.potion.shared.data.PlanReviewRepository
import dev.potion.shared.data.QuestionRepository
import dev.potion.shared.data.ModelRepository
import dev.potion.shared.data.PairingHttp
import dev.potion.shared.data.PairingRepository
import dev.potion.shared.data.KtorPairingHttp
import dev.potion.shared.data.PermissionRepository
import dev.potion.shared.data.PersonaRepository
import dev.potion.shared.data.PushRepository
import dev.potion.shared.data.QuotaRepository
import dev.potion.shared.data.RoutineRepository
import dev.potion.shared.data.SessionRepository
import dev.potion.shared.data.TaskRepository
import dev.potion.shared.data.TerminalRepository
import dev.potion.shared.data.TranscriptRepository
import dev.potion.shared.data.WorkspaceRepository
import dev.potion.shared.transport.HubFiles
import dev.potion.shared.transport.HubSocket
import dev.potion.shared.transport.KtorHubFiles
import dev.potion.shared.transport.KtorHubSocket
import dev.potion.shared.transport.potionHttp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Dónde guarda cada plataforma el emparejamiento (Android: Keystore; escritorio: archivo 0600). */
interface EndpointStore {
    fun load(): HubEndpoint?
    fun save(endpoint: HubEndpoint)
    fun clear()
}

/**
 * Raíz de composición de la app: crea el cliente del hub y los repositorios y los conecta.
 * Vive lo que vive el proceso (Application en Android, main() en escritorio).
 */
class PotionGraph(
    private val endpoints: EndpointStore,
    seqStore: SeqStore,
    socket: HubSocket = KtorHubSocket(),
    files: HubFiles = KtorHubFiles(),
    pairingHttp: PairingHttp = KtorPairingHttp(),
    val scope: CoroutineScope = CoroutineScope(SupervisorJob()),
    /** Plataforma para el `hello` (0052 §1): "android" en el teléfono, "desktop" en GPUI. */
    private val clientName: String? = null,
    private val themeStore: ThemeStore = InMemoryThemeStore(),    private val reduceMotionStore: ReduceMotionStore = InMemoryReduceMotionStore(),
    private val playfulModeStore: PlayfulModeStore = InMemoryPlayfulModeStore(),
    private val environmentFilterStore: EnvironmentFilterStore = InMemoryEnvironmentFilterStore(),
) {
    private val _endpoint = MutableStateFlow(endpoints.load())
    val endpoint: StateFlow<HubEndpoint?> = _endpoint.asStateFlow()

    private val _theme = MutableStateFlow(themeStore.load())
    val theme: StateFlow<ThemeMode> = _theme.asStateFlow()

    private val _reduceMotion = MutableStateFlow(reduceMotionStore.load())
    val reduceMotion: StateFlow<Boolean> = _reduceMotion.asStateFlow()

    private val _playfulMode = MutableStateFlow(playfulModeStore.load())
    val playfulMode: StateFlow<PlayfulMode> = _playfulMode.asStateFlow()

    private val _environmentFilter = MutableStateFlow(environmentFilterStore.load())
    /** Environment elegido en la portada y el tablero: una sola elección para los dos. */
    val environmentFilter: StateFlow<EnvironmentFilter> = _environmentFilter.asStateFlow()

    val hub = HubClient(socket, endpoint, seqStore, scope, client = clientName)
    val push = PushRepository(hub, scope)
    val personas = PersonaRepository(hub, scope)
    val sessions = SessionRepository(hub, scope)
    val loose = LooseSessionRepository(hub)
    val activities = SessionActivityStore(hub, scope)
    val transcripts = TranscriptRepository(hub, scope, activities::applyHistory)
    val permissions = PermissionRepository(hub, scope)
    val quota = QuotaRepository(hub, scope)
    val environments = EnvironmentRepository(hub)
    val models = ModelRepository(hub, scope)
    val workspace = WorkspaceRepository(hub)
    val board = BoardRepository(hub, scope)
    val debates = DebateRepository(hub, scope)
    val routines = RoutineRepository(hub, scope)
    val memoryProposals = MemoryProposalRepository(hub, scope)
    val plans = PlanReviewRepository(hub, scope)
    val questions = QuestionRepository(hub, scope)
    val terminal = TerminalRepository(hub)
    val tasks = TaskRepository(hub, scope)
    val pairing = PairingRepository(hub, pairingHttp)
    val search = SearchServiceRepository(hub)
    val deploy = DeployRepository(hub)
    val nodes = NodeRepository(hub, scope)
    val crew = CrewRepository(hub, scope)
    val evidence = EvidenceRepository(hub, files) { endpoint.value?.url }
    val attachments = AttachmentRepository(KtorAttachmentHttp(potionHttp), { endpoint.value?.url }, { endpoint.value?.token })
    val artifacts = ArtifactRepository(hub) { endpoint.value?.url }

    /** El navegador compartido de un proyecto (o el visor de artefactos con [ARTIFACT_VIEWER]). */
    fun browser(projectDir: String) = BrowserRepository(hub, projectDir)

    init {
        hub.start()
    }

    fun pair(endpoint: HubEndpoint) {
        endpoints.save(endpoint)
        _endpoint.value = endpoint
    }

    suspend fun pairWithPin(url: String, pin: String) {
        pair(pairing.exchangePin(url, pin))
    }

    fun unpair() {
        endpoints.clear()
        _endpoint.value = null
    }

    fun setTheme(mode: ThemeMode) {
        themeStore.save(mode)
        _theme.value = mode
    }

    fun setReduceMotion(reduced: Boolean) {
        reduceMotionStore.save(reduced)
        _reduceMotion.value = reduced
    }

    fun setPlayfulMode(mode: PlayfulMode) {
        playfulModeStore.save(mode)
        _playfulMode.value = mode
    }

    fun setEnvironmentFilter(filter: EnvironmentFilter) {
        environmentFilterStore.save(filter)
        _environmentFilter.value = filter
    }

    fun close() = scope.cancel()
}
