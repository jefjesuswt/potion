import { randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { createHubBus } from "./hub-events.ts";
import { Router } from "./api/router.ts";
import { boardHandlers, changesHandlers, debateHandlers, evalHandlers, harnessHandlers, memoryHandlers, modelHandlers, personaHandlers, permissionHandlers, routineHandlers, searchHandlers, sessionHandlers, taskHandlers, terminalHandlers, workspaceHandlers } from "./api/handlers.ts";
import { TerminalService } from "./terminal/terminal-service.ts";
import { bunPty, type PtySpawn } from "./terminal/pty.ts";
import { BackgroundTasks } from "./tasks/background-tasks.ts";
import { FolderBrowser } from "./workspace/folder-browser.ts";
import { FileSearch } from "./workspace/file-search.ts";
import { FALLBACK_MODELS, ModelCatalog } from "./models/model-catalog.ts";
import { GithubRepos } from "./workspace/github-repos.ts";
import { GitChanges } from "./workspace/git-changes.ts";
import { BoardService } from "./board/board-service.ts";
import { EvidenceLinks } from "./board/evidence-links.ts";
import { CardReview } from "./board/card-review.ts";
import { runCommand, type AsyncRunCommand } from "./shared/run-command.ts";
import { bunSpawn, type Spawn } from "./gates/gate-runner.ts";
import { GateService } from "./gates/gate-service.ts";
import { harnessFile } from "./gates/harness.ts";
import { workspaceFingerprint } from "./gates/workspace-fingerprint.ts";
import { DebateService } from "./debates/debate-service.ts";
import { CardRepository } from "./store/card-repository.ts";
import { DebateRepository } from "./store/debate-repository.ts";
import { RoutineRepository } from "./store/routine-repository.ts";
import { MemoryProposalRepository } from "./store/memory-proposal-repository.ts";
import { MemoryReflector } from "./personas/memory-reflector.ts";
import { createQuestions } from "./questions/create-questions.ts";
import { questionHandlers } from "./api/question-handlers.ts";
import { RoutineService } from "./routines/routine-service.ts";
import type { AskModel } from "./runtime/cheap-model.ts";
import { DEFAULT_SEARXNG_URL, resolveRuntimeLimits } from "./config/config.ts";
import { startWsServer } from "./api/ws-server.ts";
import type { TokenStore } from "./api/token-store.ts";
import { PersonaRepository } from "./personas/persona-repository.ts";
import { UserProfileFile } from "./personas/user-profile.ts";
import { PermissionBroker } from "./permissions/permission-broker.ts";
import { QuotaMeter } from "./quota/quota-meter.ts";
import type { AgentRuntime } from "./runtime/agent-runtime.ts";
import { CapacityGuard, type MemoryProbe } from "./sessions/capacity-guard.ts";
import { verdictFeedback } from "./board/verdict-feedback.ts";
import { SessionEventRecorder } from "./sessions/session-event-recorder.ts";
import { SessionService, settingsFor } from "./sessions/session-service.ts";
import { SessionQueries } from "./sessions/session-queries.ts";
import { SessionScheduler } from "./sessions/session-scheduler.ts";
import { SessionStatus } from "./sessions/session-status.ts";
import { RuntimeEventBridge } from "./sessions/runtime-event-bridge.ts";
import { LaunchSpecBuilder } from "./sessions/launch-spec.ts";
import { RoleRepository } from "./roles/role-repository.ts";
import { HubToolset } from "./coordinator/hub-toolset.ts";
import { CoordinatorNotifier } from "./coordinator/coordinator-notifier.ts";
import { WorktreeManager } from "./workspace/worktree-manager.ts";
import { ArenaService } from "./board/arena-service.ts";
import { askPersona, EvalRunner } from "./evals/eval-runner.ts";
import { firstUserText, SessionTitler, type TitleModel } from "./sessions/session-titler.ts";
import { RuntimeRegistry } from "./runtime/runtime-registry.ts";
import { openDatabase } from "./store/database.ts";
import { EventRepository } from "./store/event-repository.ts";
import { PermissionRepository } from "./store/permission-repository.ts";
import { SessionRepository } from "./store/session-repository.ts";
import { Presence } from "./api/presence.ts";
import type { HttpRoute } from "./api/http-route.ts";
import { ActionSigner } from "./push/action-signer.ts";
import { permissionActionRoute } from "./push/permission-action-route.ts";
import { PushDispatcher, type PushDetail } from "./push/push-dispatcher.ts";
import type { PushNotifier } from "./push/push-notifier.ts";
import { PairingPinStore, pairRoute } from "./pairing/pairing-pin.ts";
import { resolveReachableWsUrl } from "./pairing/pairing-url.ts";
import { startPlanReviews } from "./plans/plan-reviews.ts";
import type { PlanFiles } from "./plans/plan-files.ts";
import { planHandlers } from "./api/plan-handlers.ts";
import { createBrowserModule } from "./browser/browser-module.ts";
import { browserHandlers } from "./api/browser-handlers.ts";
import type { LaunchChromium } from "./browser/chromium-process.ts";
import type { Cdp } from "./browser/cdp-client.ts";
import type { Screenshot } from "./artifacts/artifact-thumbnails.ts";
import { SearxngClient, type FetchLike } from "./search/searxng-client.ts";
import { SearxngService } from "./search/searxng-autostart.ts";

export type PushOptions = { notifier: PushNotifier; secret: string; hubUrl: string; detail: PushDetail };

export type SearchOptions = {
  searxngUrl?: string;
  autostart?: boolean;
  fetch?: FetchLike;
  run?: AsyncRunCommand;
  which?: (bin: string) => string | null;
  warn?: (message: string) => void;
};

export type HubOptions = {
  dbPath: string;
  personasDir: string;
  host: string;
  port: number;
  maxConcurrentSessions: number;
  /** Límites de concurrencia por runtime (`claude`, `opencode`, `agy`…). Si se omite, salen de defaults + maxConcurrentSessions. */
  runtimeLimits?: Record<string, number>;
  minFreeMemoryMb: number;
  /** Explorador de carpetas y repos de GitHub (los tests pasan unos falsos). */
  folders?: FolderBrowser;
  github?: GithubRepos;
  git?: GitChanges;
  /** Para tests: lanza los gates del harness sin procesos reales. */
  gateSpawn?: Spawn;
  /** Para tests: shells falsas en vez de un PTY real. */
  ptySpawn?: PtySpawn;
  /** Carpeta de datos de Potion (~/.potion). Por defecto, la que contiene personasDir. */
  home?: string;
  /** Runtime por defecto ("claude"). */
  runtime: AgentRuntime;
  /** Otros runtimes por nombre, p. ej. { opencode }. */
  extraRuntimes?: Record<string, AgentRuntime>;
  tokens: TokenStore;
  memoryProbe?: MemoryProbe;
  /** Plazos ajustables; solo los tests los cambian. */
  helloTimeoutMs?: number;
  interruptTurnEndTimeoutMs?: number;
  /** Sin esto no hay notificaciones push. */
  push?: PushOptions;
  /** Dónde buscar roles, en orden. Por defecto: `<home>/roles` y luego los `roles/` del repo. */
  rolesDirs?: string[];
  /** Modelos que generan títulos de sesión, en orden. Sin esto, solo se usa el título que dé el runtime (los tests no generan). */
  titleModels?: TitleModel[];
  /** Solo tests: mock del modelo para el paso `reflect`. */
  reflectAsk?: AskModel;
  /** Solo tests: dónde se copian las versiones de los planes (por defecto, `<proyecto>/.potion/plans`). */
  planFiles?: PlanFiles;
  /** Solo tests: Chromium y CDP falsos para el navegador compartido. */
  browser?: { launch: LaunchChromium; connect: (port: number) => Promise<Cdp>; screenshot?: Screenshot };
  /** Configuración y dependencias inyectables de búsqueda web (SearXNG local). */
  search?: SearchOptions;
  /** Cierre limpio invocado por `hub.shutdown` (en producción, el mismo camino que SIGTERM). */
  onShutdown?: () => void | Promise<void>;
};

/** Roles que trae el repo (roles/*.yaml), relativos a este archivo. */
const BUNDLED_ROLES_DIR = join(import.meta.dir, "../../roles");
const STOP_TIMEOUT_MS = 1_000;

/** Raíz de composición: crea y conecta todas las piezas. La usan main.ts, los tests y el smoke test. */
export function createHub(o: HubOptions) {
  const now = Date.now;
  const db = openDatabase(o.dbPath);
  const sessionsRepo = new SessionRepository(db);
  const events = new EventRepository(db);
  const permissionsRepo = new PermissionRepository(db);
  // Al arrancar no hay procesos vivos: lo que quedó abierto se cierra.
  sessionsRepo.markOrphansStopped(now());
  permissionsRepo.expireAllPending(now());

  const bus = createHubBus();
  const personas = new PersonaRepository(o.personasDir);
  const models = new ModelCatalog();
  // Sesiones de antes de que existieran los ajustes por sesión: heredan los de su persona.
  sessionsRepo.backfillSettings((personaId) => {
    const p = personas.get(personaId);
    return p ? settingsFor(p) : { model: FALLBACK_MODELS[1]!.value, effort: null, permissionMode: "default" };
  });
  const permissions = new PermissionBroker(permissionsRepo, bus);
  // SessionStatus y SessionService se crean después: el broker los usa por cierre.
  let sessions: SessionService | undefined;
  let status: SessionStatus | undefined;
  const questions = createQuestions({ db, bus, permissions, signal: (id, s) => status?.signal(id, s), send: (id, text) => sessions?.send(id, text, "queue") });
  const quota = new QuotaMeter(bus);
  const home = o.home ?? dirname(o.personasDir);
  const userProfile = new UserProfileFile(join(home, "USER.md"));
  const recorder = new SessionEventRecorder(events, bus);
  const sessionQueries = new SessionQueries(sessionsRepo, events);
  // Las herramientas del hub son adaptadores sobre el Router, que se crea más abajo (depende de SessionService).
  let router: Router | undefined;
  const worktrees = new WorktreeManager(join(home, "worktrees"));
  const roles = new RoleRepository(o.rolesDirs ?? [join(home, "roles"), BUNDLED_ROLES_DIR]);
  const searxngUrl = o.search?.searxngUrl ?? DEFAULT_SEARXNG_URL;
  const searchAutostart = o.search?.autostart ?? false;
  const searchClient = new SearxngClient({ baseUrl: searxngUrl, fetch: o.search?.fetch });
  const searchService = new SearxngService({
    baseUrl: searxngUrl,
    autostart: searchAutostart,
    fetch: o.search?.fetch,
    run: o.search?.run,
    which: o.search?.which,
    warn: o.search?.warn,
  });
  const toolset = new HubToolset({
    dispatch: (type, payload, ctx) => router!.dispatch(type, payload, ctx),
    queries: sessionQueries,
    worktrees,
    questions,
    search: searchClient,
  });
  // Los modelos de otros runtimes tardan unos segundos (opencode los lee de su CLI): `models.list` los
  // espera, o la app que se conecta justo al arrancar el hub se quedaría solo con los de Claude.
  // Si fallan, se sigue sin ellos.
  models.loading = Promise.all(
    Object.entries(o.extraRuntimes ?? {}).map(([name, runtime]) => runtime.listModels?.().then(
      (m) => (m.length ? models.update(m, name) : console.warn(`Modelos de ${name}: su CLI no devolvió ninguno`)),
      (e) => console.warn(`Modelos de ${name}: no se pudieron leer (${e instanceof Error ? e.message : e})`),
    )),
  ).then(() => {});
  const runtimes = new RuntimeRegistry({ claude: o.runtime, ...o.extraRuntimes });
  status = new SessionStatus(sessionsRepo, bus);
  const backgroundTasks = new BackgroundTasks(bus);
  const terminals = new TerminalService(o.ptySpawn ?? bunPty, bus);
  const plans = startPlanReviews(db, bus, sessionsRepo, o.planFiles);
  // El Chromium del hub corre en esta máquina: 0.0.0.0 no es una dirección a la que ir.
  const hubOrigin = () => `http://${["0.0.0.0", "::"].includes(o.host) ? "127.0.0.1" : o.host}:${server.port}`;
  const browser = createBrowserModule({ home, bus, origin: hubOrigin, ...o.browser });
  sessions = new SessionService({
    sessions: sessionsRepo,
    personas,
    runtimes,
    permissions,
    recorder,
    status,
    scheduler: new SessionScheduler(
      new CapacityGuard(resolveRuntimeLimits(o.maxConcurrentSessions, o.runtimeLimits), o.minFreeMemoryMb, o.memoryProbe, o.maxConcurrentSessions),
      bus,
    ),
    bridge: new RuntimeEventBridge({ status, recorder, sessions: sessionsRepo, quota, permissions, questions, bus, models, tasks: backgroundTasks, plans }),
    specs: new LaunchSpecBuilder(roles, toolset, userProfile, browser.sessionMcp),
    interruptTurnEndTimeoutMs: o.interruptTurnEndTimeoutMs,
    chatsDir: join(home, "chats"),
  });
  new CoordinatorNotifier(bus, sessionsRepo, sessions).start();

  const board = new BoardService({
    cards: new CardRepository(db),
    sessions: { exists: (id) => sessionsRepo.get(id) !== null },
    personas: { exists: (id) => personas.get(id) !== null },
    evidenceRoots: [home],
    bus,
    gates: { check: (card) => gates.check(card) },
  });
  /** Encola un mensaje para el worker de una tarjeta (gate que falla, FAIL del revisor). */
  const tellOwner = (sessionId: string, text: string) => {
    try {
      sessions.send(sessionId, text, "queue");
    } catch (err) {
      console.error(`[board] no se pudo avisar a la sesión ${sessionId}:`, (err as Error).message);
    }
  };
  const gates = new GateService({
    board,
    workDir: (card) => {
      try {
        return card.ownerSessionId ? sessionQueries.projectDir(card.ownerSessionId) : card.projectDir;
      } catch {
        return card.projectDir; // la sesión ya no existe
      }
    },
    harness: harnessFile,
    spawn: o.gateSpawn ?? bunSpawn,
    fingerprint: (dir) => workspaceFingerprint(dir, runCommand),
    tellOwner,
    evidenceDir: join(home, "evidence", "gates"),
  });
  bus.on("session.event", ({ sessionId, event }) => event.kind === "turn_end" && void gates.onTurnEnd(sessionId), { deferred: true });
  const titler = new SessionTitler({
    sessions: sessionsRepo,
    runtimes,
    personas,
    firstMessage: (id) => firstUserText(sessionQueries.history(id)),
    bus,
    models: o.titleModels ?? [],
  });
  bus.on("session.event", ({ sessionId, event }) => event.kind === "turn_end" && void titler.onTurnEnd(sessionId), { deferred: true });
  verdictFeedback(bus, tellOwner);
  // ponytail: secreto por proceso; al reiniciar el hub caducan los enlaces (duran 15 min de todos modos).
  const git = o.git ?? new GitChanges();
  const review = new CardReview({ board, sessions: { start: (i, a) => sessions.start(i, a), projectDir: (id) => sessionQueries.projectDir(id) }, git, bus });
  review.start();
  const arena = new ArenaService({
    board,
    sessions: { start: (i, a) => sessions.start(i, a), stop: (id) => sessions.stop(id) },
    worktrees,
    gates: (dir, card) => gates.probe(card, dir),
    git,
    ask: (judgeId, prompt) => askPersona(personas.get(judgeId), prompt, runtimes, roles),
    defaultJudge: () => personas.list().find((p) => p.role === "revisor")?.id,
    bus,
  });
  arena.start();
  const evals = new EvalRunner({ personas, roles, runtimes, storeDir: join(home, "evals") });
  const debates = new DebateService({ sessions: { start: (i, a) => sessions.start(i, a), send: (id, text, mode, a) => sessions.send(id, text, mode, a) }, members: (ids) => ids.flatMap((id) => personas.get(id) ?? []).map((p) => ({ id: p.id, name: p.name, role: p.role })), bus, store: new DebateRepository(db) });
  debates.start();
  const routines = new RoutineService({ store: new RoutineRepository(db), personas: { exists: (id) => personas.get(id) !== null }, sessions: { start: (i, a) => sessions.start(i, a) }, bus });
  routines.start();
  const reflector = new MemoryReflector({ store: new MemoryProposalRepository(db), personas, sessions: sessionsRepo, history: (id) => sessionQueries.history(id), runtimes, bus, models: o.titleModels ?? (o.reflectAsk ? [{ runtime: "claude", model: "haiku" }] : []), ask: o.reflectAsk });
  bus.on("session.status", ({ sessionId, state }) => state === "stopped" && void reflector.onSessionStopped(sessionId), { deferred: true });
  const evidenceLinks = new EvidenceLinks({ board, secret: randomBytes(32).toString("hex") });
  const pairingPins = new PairingPinStore(o.tokens.token);
  const pairingUrl = () => resolveReachableWsUrl({ host: o.host, port: server?.port ?? o.port, pushHubUrl: o.push?.hubUrl });

  let shutdownRequested = false;
  let closeHub = async () => {};
  const requestShutdown = () => {
    if (shutdownRequested) return;
    shutdownRequested = true;
    // Deja salir el ack de `hub.shutdown` antes de cerrar el servidor WebSocket.
    setTimeout(() => void (o.onShutdown ? o.onShutdown() : closeHub()), 20);
  };

  router = new Router()
    .register(personaHandlers(personas, userProfile))
    .register(sessionHandlers(sessions, sessionQueries))
    .register(modelHandlers(models, runtimes))
    .register(changesHandlers(sessionQueries, git))
    .register(permissionHandlers(permissions))
    .register(questionHandlers(questions))
    .register(boardHandlers(board, evidenceLinks, review, gates, arena))
    .register(harnessHandlers(gates, harnessFile))
    .register(debateHandlers(debates))
    .register(terminalHandlers(terminals))
    .register(taskHandlers(backgroundTasks))
    .register(evalHandlers(evals))
    .register(routineHandlers(routines))
    .register(memoryHandlers(reflector))
    .register(planHandlers(plans))
    .register(browserHandlers({ ...browser, bus, origin: hubOrigin }))
    .register(searchHandlers(searchService, requestShutdown))
    .register(workspaceHandlers(o.folders ?? new FolderBrowser(), o.github ?? new GithubRepos(), new FileSearch()))
    .register({ "pairing.info": () => ({ wsUrl: pairingUrl().wsUrl, ...pairingPins.create() }) });

  const presence = new Presence();
  const routes: HttpRoute[] = [evidenceLinks.route(), pairRoute(pairingPins), ...browser.routes];
  if (o.push) {
    const signer = new ActionSigner(o.push.secret);
    routes.push(permissionActionRoute(permissions, signer));
    new PushDispatcher({
      bus,
      notifier: o.push.notifier,
      signer,
      isAppInForeground: () => presence.hasForegroundClient(),
      personaName: (id) => personas.get(id)?.name ?? id,
      sessionTitle: (id) => sessionsRepo.get(id)?.title ?? id,
      hubUrl: o.push.hubUrl,
      detail: o.push.detail,
    }).start();
  }

  const server = startWsServer({ router, tokens: o.tokens, bus, events, permissions, quota, presence, routes, helloTimeoutMs: o.helloTimeoutMs }, o.host, o.port);
  if (searchAutostart) void searchService.autostart();

  closeHub = async () => {
    routines.stop();
    sessions.stopAll();
    terminals.closeAll();
    browser.browsers.closeAll();
    // ponytail: tope de espera. En Bun 1.3.14 para Windows, stop() no resuelve nunca si el servidor
    // cerró antes una conexión (4001/4003), aunque el puerto queda libre al momento. Quitar si Bun lo arregla.
    await Promise.race([server.stop(true), Bun.sleep(STOP_TIMEOUT_MS)]);
    db.close();
  };

  return {
    server, sessions, queries: sessionQueries, board, debates, routines, reflector, plans, bus,
    url: `ws://${server.hostname}:${server.port}/ws`,
    createPairing: () => ({ ...pairingUrl(), ...pairingPins.create() }),
    close: closeHub,
  };
}

export type Hub = ReturnType<typeof createHub>;
