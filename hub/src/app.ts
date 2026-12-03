import { routineAnswer } from "./routines/routine-access.ts";
import { dirname, join } from "node:path";
import { version as POTION_VERSION } from "../package.json";
import type { HubOptions, PushOptions } from "./app-options.ts";
import { createBoardStack, createMainNodeStack, createTeamServices } from "./app-workflows.ts";
import type { HttpRoute } from "./api/http-route.ts";
import { createHubRouter } from "./api/hub-router.ts";
import { Presence } from "./api/presence.ts";
import { HUMAN_CONTEXT, type Router } from "./api/router.ts";
import { startWsServer } from "./api/ws-server.ts";
import { createBrowserModule } from "./browser/browser-module.ts";
import { DEFAULT_SEARXNG_URL, resolveRuntimeLimits } from "./config/config.ts";
import { CoordinatorNotifier } from "./coordinator/coordinator-notifier.ts";
import { HubToolset } from "./coordinator/hub-toolset.ts";
import { createHubBus, type HubBus } from "./hub-events.ts";
import { createDefaultLooseSources } from "./loose/default-sources.ts";
import { LooseSessionService } from "./loose/loose-session-service.ts";
import { FALLBACK_MODELS, ModelCatalog } from "./models/model-catalog.ts";
import { NodeLink } from "./nodes/node-link.ts";
import { deriveNodeWsUrl, loadNodeConfig } from "./nodes/node-pairing.ts";
import { PairingPinStore, pairRoute } from "./pairing/pairing-pin.ts";
import { resolveReachableWsUrl } from "./pairing/pairing-url.ts";
import { PermissionBroker } from "./permissions/permission-broker.ts";
import { PersonaRepository } from "./personas/persona-repository.ts";
import { UserProfileFile } from "./personas/user-profile.ts";
import { startPlanReviews } from "./plans/plan-reviews.ts";
import { ActionSigner } from "./push/action-signer.ts";
import { permissionActionRoute } from "./push/permission-action-route.ts";
import { PushDispatcher } from "./push/push-dispatcher.ts";
import { createQuestions } from "./questions/create-questions.ts";
import { QuotaMeter } from "./quota/quota-meter.ts";
import { BUNDLED_ROLES } from "./roles/bundled-roles.ts";
import { RoleRepository } from "./roles/role-repository.ts";
import { RuntimeRegistry } from "./runtime/runtime-registry.ts";
import { SearxngService } from "./search/searxng-autostart.ts";
import { SearxngClient } from "./search/searxng-client.ts";
import { CapacityGuard } from "./sessions/capacity-guard.ts";
import { LaunchSpecBuilder } from "./sessions/launch-spec.ts";
import { RuntimeEventBridge } from "./sessions/runtime-event-bridge.ts";
import { SessionEventRecorder } from "./sessions/session-event-recorder.ts";
import { SessionQueries } from "./sessions/session-queries.ts";
import { SessionScheduler } from "./sessions/session-scheduler.ts";
import { SessionService, settingsFor } from "./sessions/session-service.ts";
import { SessionStatus } from "./sessions/session-status.ts";
import { openDatabase } from "./store/database.ts";
import { EventRepository } from "./store/event-repository.ts";
import { PermissionRepository } from "./store/permission-repository.ts";
import { SessionRepository } from "./store/session-repository.ts";
import { BackgroundTasks } from "./tasks/background-tasks.ts";
import { bunPty } from "./terminal/pty.ts";
import { TerminalService } from "./terminal/terminal-service.ts";
import { FolderBrowser } from "./workspace/folder-browser.ts";
import { GitChanges } from "./workspace/git-changes.ts";
import { WorktreeManager } from "./workspace/worktree-manager.ts";

export type { HubOptions, PushOptions, SearchOptions } from "./app-options.ts";

const STOP_TIMEOUT_MS = 1_000;

function createSearchStack(search: HubOptions["search"]) {
  const baseUrl = search?.searxngUrl ?? DEFAULT_SEARXNG_URL;
  const autostart = search?.autostart ?? false;
  const client = new SearxngClient({ baseUrl, fetch: search?.fetch });
  const service = new SearxngService({
    baseUrl,
    autostart,
    fetch: search?.fetch,
    run: search?.run,
    which: search?.which,
    warn: search?.warn,
  });
  return { client, service, autostart };
}

function loadExtraRuntimeModels(models: ModelCatalog, extraRuntimes: HubOptions["extraRuntimes"]) {
  // Los modelos de otros runtimes tardan unos segundos (opencode los lee de su CLI): `models.list` los
  // espera, o la app que se conecta justo al arrancar el hub se quedaría solo con los de Claude.
  // Si fallan, se sigue sin ellos.
  models.loading = Promise.all(
    Object.entries(extraRuntimes ?? {}).map(([name, runtime]) => runtime.listModels?.().then(
      (m) => (m.length ? models.update(m, name) : console.warn(`Modelos de ${name}: su CLI no devolvió ninguno`)),
      (e) => console.warn(`Modelos de ${name}: no se pudieron leer (${e instanceof Error ? e.message : e})`),
    )),
  ).then(() => {});
}

function attachPush(
  push: PushOptions,
  bus: HubBus,
  permissions: PermissionBroker,
  presence: Presence,
  personas: PersonaRepository,
  sessionsRepo: SessionRepository,
): HttpRoute {
  const signer = new ActionSigner(push.secret);
  new PushDispatcher({
    bus,
    notifier: push.notifier,
    signer,
    isAppInForeground: () => presence.hasForegroundClient(),
    personaName: (id) => personas.get(id)?.name ?? id,
    sessionTitle: (id) => sessionsRepo.get(id)?.title ?? id,
    hubUrl: push.hubUrl,
    detail: push.detail,
  }).start();
  return permissionActionRoute(permissions, signer);
}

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
  const runtimes = new RuntimeRegistry({ claude: o.runtime, ...o.extraRuntimes });
  const personas = new PersonaRepository(o.personasDir, undefined, () => runtimes.names());
  const models = new ModelCatalog();
  // Sesiones de antes de que existieran los ajustes o el runtime por sesión: heredan los de su persona.
  sessionsRepo.backfillSettings((personaId) => {
    const p = personas.get(personaId);
    return p ? settingsFor(p) : { model: FALLBACK_MODELS[1]!.value, effort: null, permissionMode: "default" };
  });
  sessionsRepo.backfillRuntime((personaId) => personas.get(personaId)?.runtime ?? "claude");
  const permissions = new PermissionBroker(permissionsRepo, bus);
  // SessionStatus y SessionService se crean después: el broker los usa por cierre.
  let sessions: SessionService | undefined;
  let status: SessionStatus | undefined;
  const questions = createQuestions({ db, bus, permissions, signal: (id, s) => status?.signal(id, s), send: (id, text) => sessions?.send(id, text, "queue") });
  const quota = new QuotaMeter(bus);
  const home = o.home ?? dirname(o.personasDir);
  const nodeConfig = o.node ?? loadNodeConfig(home);
  let effectiveHost = o.host;
  if (nodeConfig && effectiveHost !== "127.0.0.1") {
    console.log(`Modo nodo (${nodeConfig.name}): ignorando host "${effectiveHost}", escuchando solo en 127.0.0.1.`);
    effectiveHost = "127.0.0.1";
  }
  const userProfile = new UserProfileFile(join(home, "USER.md"));
  const recorder = new SessionEventRecorder(events, bus);
  const sessionQueries = new SessionQueries(sessionsRepo, events);
  // Las herramientas del hub son adaptadores sobre el Router, que se crea más abajo (depende de SessionService).
  let router: Pick<Router, "dispatch"> | undefined;
  const worktrees = new WorktreeManager(join(home, "worktrees"));
  const roles = new RoleRepository(o.rolesDirs ?? [join(home, "roles")], undefined, BUNDLED_ROLES);
  const search = createSearchStack(o.search);
  const toolset = new HubToolset({
    dispatch: (type, payload, ctx) => router!.dispatch(type, payload, ctx),
    queries: sessionQueries,
    worktrees,
    questions,
    search: search.client,
  });
  loadExtraRuntimeModels(models, o.extraRuntimes);

  status = new SessionStatus(sessionsRepo, bus);
  const backgroundTasks = new BackgroundTasks(bus);
  const terminals = new TerminalService(o.ptySpawn ?? bunPty, bus);
  const plans = startPlanReviews(db, bus, sessionsRepo, o.planFiles);
  // El Chromium del hub corre en esta máquina: 0.0.0.0 no es una dirección a la que ir.
  const hubOrigin = () => `http://${["0.0.0.0", "::"].includes(effectiveHost) ? "127.0.0.1" : effectiveHost}:${server.port}`;
  const browser = createBrowserModule({ home, bus, origin: hubOrigin, ...o.browser });
  const chatsDir = join(home, "chats");
  const folders = o.folders ?? new FolderBrowser();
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
    chatsDir,
  });
  const looseSources = o.looseSources ?? createDefaultLooseSources({
    runtimes,
    sessions: sessionsRepo,
    folders,
    chatsDir,
    opencodeExecutable: o.opencodeExecutable,
  });
  const loose = new LooseSessionService({ sources: looseSources, sessions });
  new CoordinatorNotifier(bus, sessionsRepo, sessions).start();

  const git = o.git ?? new GitChanges();
  const { board, gates, review, arena, evidenceLinks } = createBoardStack({
    db, home, bus, personas, roles, runtimes, sessionsRepo, sessions, sessionQueries, worktrees, git, gateSpawn: o.gateSpawn,
  });
  const { evals, debates, routines, reflector } = createTeamServices({
    db, home, bus, personas, roles, runtimes, sessionsRepo, sessions, sessionQueries, board, titleModels: o.titleModels, reflectAsk: o.reflectAsk,
  });
  // Las corridas de una rutina no tienen a nadie delante: sus permisos los responde la política de la rutina.
  permissions.setAutoAnswer((sessionId, ask) => {
    const r = routines.routineForSession(sessionId);
    return r ? routineAnswer(r.name, r.access, ask) : null;
  });

  const pairingPins = new PairingPinStore(o.tokens.token);
  const pairingUrl = () => resolveReachableWsUrl({ host: effectiveHost, port: server?.port ?? o.port, pushHubUrl: o.push?.hubUrl });
  const mainNodes = nodeConfig ? undefined : createMainNodeStack({ db, bus, sessionsRepo, events, personas, timings: o.nodes });

  let shutdownRequested = false;
  let closeHub = async () => {};
  const requestShutdown = () => {
    if (shutdownRequested) return;
    shutdownRequested = true;
    // Deja salir el ack de `hub.shutdown` antes de cerrar el servidor WebSocket.
    setTimeout(() => void (o.onShutdown ? o.onShutdown() : closeHub()), 20);
  };

  const baseRouter = createHubRouter({
    chatsDir,
    personas, userProfile, sessions, sessionQueries, loose, models, runtimes, git, permissions, questions,
    board, evidenceLinks, review, gates, arena, debates, terminals, backgroundTasks, evals, routines,
    reflector, plans, browser, bus, hubOrigin, searchService: search.service, requestShutdown,
    folders, github: o.github, pairingUrl, pairingPins, nodes: mainNodes?.handlersDeps,
  });
  router = mainNodes ? mainNodes.wrapRouter(baseRouter) : baseRouter;

  const presence = new Presence();
  const routes: HttpRoute[] = [evidenceLinks.route(), pairRoute(pairingPins), ...browser.routes];
  if (mainNodes) routes.push(mainNodes.pairRoute);
  if (o.push) routes.push(attachPush(o.push, bus, permissions, presence, personas, sessionsRepo));

  const server = startWsServer(
    {
      router,
      tokens: o.tokens,
      bus,
      events,
      permissions: mainNodes ? { list: () => [...permissions.list(), ...mainNodes.remotePermissions.list()] } : permissions,
      quota,
      presence,
      nodeChannel: mainNodes?.channel,
      routes,
      helloTimeoutMs: o.helloTimeoutMs,
    },
    effectiveHost,
    o.port,
  );
  const nodeLink = nodeConfig
    ? new NodeLink({
        url: deriveNodeWsUrl(nodeConfig.main),
        token: nodeConfig.token,
        name: nodeConfig.name,
        version: POTION_VERSION,
        runtimes: () => [...runtimes.names()],
        dispatch: (type, payload) => baseRouter.dispatch(type, payload, HUMAN_CONTEXT),
        bus,
        heartbeatMs: o.node?.heartbeatMs ?? o.nodeTimings?.heartbeatMs,
        initialReconnectMs: o.node?.initialReconnectMs ?? o.nodeTimings?.initialReconnectMs,
        maxReconnectMs: o.node?.maxReconnectMs ?? o.nodeTimings?.maxReconnectMs,
      })
    : undefined;
  nodeLink?.start();
  if (search.autostart) void search.service.autostart();

  closeHub = async () => {
    nodeLink?.stop();
    mainNodes?.channel.close();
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
    nodeMode: Boolean(nodeConfig),
    nodeConfig,
    url: `ws://${server.hostname}:${server.port}/ws`,
    createPairing: () => ({ ...pairingUrl(), ...pairingPins.create() }),
    close: closeHub,
  };
}

export type Hub = ReturnType<typeof createHub>;
