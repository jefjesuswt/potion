import { dirname, join } from "node:path";
import { version as POTION_VERSION } from "../package.json";
import type { HubOptions } from "./app-options.ts";
import { createBoardStack, createMainNodeStack, createTeamServices } from "./app-workflows.ts";
import type { HttpRoute } from "./api/http-route.ts";
import { createHubRouter } from "./api/hub-router.ts";
import { Presence } from "./api/presence.ts";
import { HUMAN_CONTEXT, type Router } from "./api/router.ts";
import { startWsServer } from "./api/ws-server.ts";
import { createBrowserModule } from "./browser/browser-module.ts";
import { envelope } from "./api/envelope.ts";
import { DEFAULT_SEARXNG_URL, resolveRuntimeLimits } from "./config/config.ts";
import { CoordinatorNotifier } from "./coordinator/coordinator-notifier.ts";
import { HubToolset } from "./coordinator/hub-toolset.ts";
import { createHubBus, type HubBus } from "./hub-events.ts";
import { closeHub, shutdownTrigger } from "./hub-lifecycle.ts";
import { createDefaultLooseSources } from "./loose/default-sources.ts";
import { LooseSessionService } from "./loose/loose-session-service.ts";
import { ModelCatalog } from "./models/model-catalog.ts";
import { NodeLink } from "./nodes/node-link.ts";
import { deriveNodeWsUrl, listenHost, loadNodeConfig } from "./nodes/node-pairing.ts";
import { withRemotePermissions } from "./nodes/remote-permissions.ts";
import { PairingPinStore, pairRoute } from "./pairing/pairing-pin.ts";
import { resolveReachableWsUrl } from "./pairing/pairing-url.ts";
import { PermissionBroker } from "./permissions/permission-broker.ts";
import { PersonaRepository } from "./personas/persona-repository.ts";
import { UserProfileFile } from "./personas/user-profile.ts";
import { startPlanReviews } from "./plans/plan-reviews.ts";
import { attachPushStack } from "./push/push-stack.ts";
import type { PushWire } from "./push/websocket-notifier.ts";
import { AttachmentStore } from "./attachments/attachment-store.ts";
import { attachmentRoute } from "./attachments/attachment-route.ts";
import { attachmentLinks } from "./attachments/attachment-links.ts";
import { createQuestions } from "./questions/create-questions.ts";
import { QuotaMeter } from "./quota/quota-meter.ts";
import { BUNDLED_ROLES } from "./roles/bundled-roles.ts";
import { RoleRepository } from "./roles/role-repository.ts";
import { routinePermissionPolicy } from "./routines/routine-permission-policy.ts";
import { RuntimeRegistry } from "./runtime/runtime-registry.ts";
import { SearxngService } from "./search/searxng-autostart.ts";
import { SearxngClient } from "./search/searxng-client.ts";
import { CapacityGuard } from "./sessions/capacity-guard.ts";
import { LaunchSpecBuilder } from "./sessions/launch-spec.ts";
import { RuntimeEventBridge } from "./sessions/runtime-event-bridge.ts";
import { SessionEventRecorder } from "./sessions/session-event-recorder.ts";
import { SessionQueries } from "./sessions/session-queries.ts";
import { SessionScheduler } from "./sessions/session-scheduler.ts";
import { SessionService } from "./sessions/session-service.ts";
import { SessionStatus } from "./sessions/session-status.ts";
import { openDatabase } from "./store/database.ts";
import { EventRepository } from "./store/event-repository.ts";
import { PermissionRepository } from "./store/permission-repository.ts";
import { SessionRepository } from "./store/session-repository.ts";
import { runStartupMaintenance } from "./store/startup-maintenance.ts";
import { acquireInstanceLock, type InstanceLock } from "./store/instance-lock.ts";
import { BackgroundCommands } from "./commands/background-commands.ts";
import { SessionConnectorRegistry } from "./sessions/session-connectors.ts";
import { RestartCoordinator } from "./deploy/restart-coordinator.ts";
import { blastRadius } from "./permissions/blast-radius.ts";
import { DeployLauncher } from "./deploy/deploy-launcher.ts";
import { BUILD } from "./deploy/build-info.ts";
import { hubBinaryRoute } from "./deploy/hub-binary.ts";
import { CrewTracker } from "./crew/crew-tracker.ts";
import { createWebHandler } from "./web/static-web.ts";
import { bunPty } from "./terminal/pty.ts";
import { TerminalService } from "./terminal/terminal-service.ts";
import { FolderBrowser } from "./workspace/folder-browser.ts";
import { GitChanges } from "./workspace/git-changes.ts";
import { WorktreeManager } from "./workspace/worktree-manager.ts";

export type { HubOptions, PushOptions, SearchOptions } from "./app-options.ts";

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

/** Cable del push a los WebSocket abiertos (0052, opción a). Solo la raíz toca el transporte. */
function pushWire(): PushWire {
  type Sender = { send(data: string): void };
  const sendAll = (msg: string, to: object[]) => {
    for (const conn of to) {
      try {
        (conn as unknown as Sender).send(msg);
      } catch (err) {
        console.warn("[push] no pude escribir en el WebSocket", err);
      }
    }
  };
  return {
    pushNotify: (payload, to) => sendAll(envelope("push.notify", { payload }), to),
    pushCancel: (tag, to) => sendAll(envelope("push.cancel", { tag }), to),
  };
}

/** Raíz de composición: crea y conecta todas las piezas. La usan main.ts, los tests y el smoke test. */
export function createHub(o: HubOptions) {
  // Antes de abrir ni migrar la base: si otro hub vivo usa la misma, este no debe correr el mantenimiento
  // de arranque (marcaría huérfanas sus sesiones). El candado se toma aquí; la base se abre después.
  const lock = acquireInstanceLock(o.dbPath);
  try {
    return createHubWithLock(o, lock);
  } catch (err) {
    lock.release();
    throw err;
  }
}

function createHubWithLock(o: HubOptions, lock: InstanceLock) {
  const now = Date.now;
  const db = openDatabase(o.dbPath);
  const sessionsRepo = new SessionRepository(db);
  const events = new EventRepository(db);
  const permissionsRepo = new PermissionRepository(db);

  const bus = createHubBus();
  const runtimes = new RuntimeRegistry({ claude: o.runtime, ...o.extraRuntimes });
  const personas = new PersonaRepository(o.personasDir, undefined, () => runtimes.names());
  const home = o.home ?? dirname(o.personasDir);
  runStartupMaintenance({ sessions: sessionsRepo, permissions: permissionsRepo, personas, now: now(), dirs: { chats: join(home, "chats"), worktrees: join(home, "worktrees") } });
  const models = new ModelCatalog();
  // shortcut: mide en el bucle del hub (máx. ~3 s por comando, solo si es destructivo); asíncrono si molesta.
  const permissions = new PermissionBroker(permissionsRepo, bus, Date.now, (sid, ask) =>
    ask.toolName === "Bash" ? blastRadius(String((ask.input as { command?: unknown }).command ?? ""), sessionQueries.projectDir(sid)) : undefined);
  // SessionStatus y SessionService se crean después: el broker los usa por cierre.
  let sessions: SessionService | undefined;
  let status: SessionStatus | undefined;
  const questions = createQuestions({ db, bus, permissions, signal: (id, s) => status?.signal(id, s), send: (id, text) => sessions?.notify(id, text, "answers") });
  const quota = new QuotaMeter(bus);
  const nodeConfig = o.node ?? loadNodeConfig(home);
  const effectiveHost = listenHost(o.host, nodeConfig);
  const userProfile = new UserProfileFile(join(home, "USER.md"));
  const recorder = new SessionEventRecorder(events, bus);
  const sessionQueries = new SessionQueries(sessionsRepo, events);
  // Las herramientas del hub son adaptadores sobre el Router, que se crea más abajo (depende de SessionService).
  let router: Pick<Router, "dispatch"> | undefined;
  const worktrees = new WorktreeManager(join(home, "worktrees"));
  const roles = new RoleRepository(o.rolesDirs ?? [join(home, "roles")], undefined, BUNDLED_ROLES);
  const search = createSearchStack(o.search);
  const crew = new CrewTracker(bus);
  const toolset = new HubToolset({
    dispatch: (type, payload, ctx) => router!.dispatch(type, payload, ctx),
    queries: sessionQueries,
    worktrees,
    questions,
    search: search.client,
    crew,
    permissions,
  });
  loadExtraRuntimeModels(models, o.extraRuntimes);

  status = new SessionStatus(sessionsRepo, bus);
  const backgroundCommands = new BackgroundCommands(bus);
  const connectors = new SessionConnectorRegistry(bus);
  const terminals = new TerminalService(o.ptySpawn ?? bunPty, bus);
  const plans = startPlanReviews(db, bus, sessionsRepo, status, o.planFiles);
  // El Chromium del hub corre en esta máquina: 0.0.0.0 no es una dirección a la que ir.
  const hubOrigin = () => `http://${["0.0.0.0", "::"].includes(effectiveHost) ? "127.0.0.1" : effectiveHost}:${server.port}`;
  const browser = createBrowserModule({ home, bus, origin: hubOrigin, ...o.browser });
  const chatsDir = join(home, "chats");
  const folders = o.folders ?? new FolderBrowser();
  const attachments = new AttachmentStore({ home, sessions: sessionsRepo });
  attachments.pruneDrafts();
  const attachmentFiles = attachmentLinks(attachments);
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
    bridge: new RuntimeEventBridge({ status, recorder, sessions: sessionsRepo, quota, permissions, questions, bus, models, commands: backgroundCommands, plans, connectors, crew }),
    specs: new LaunchSpecBuilder(roles, toolset, userProfile, browser.sessionMcp),
    attachments,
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
  const { board, gates, review, arena, evidenceLinks, archiveSweep } = createBoardStack({
    db, home, bus, personas, roles, runtimes, sessionsRepo, sessions, sessionQueries, worktrees, git, gateSpawn: o.gateSpawn,
    archiveAfterDays: o.archiveAfterDays ?? o.board?.archiveAfterDays,
  });
  const { evals, debates, routines, reflector } = createTeamServices({
    db, home, bus, personas, roles, runtimes, sessionsRepo, sessions, sessionQueries, board, titleModels: o.titleModels, reflectAsk: o.reflectAsk,
  });
  permissions.setAutoAnswer(routinePermissionPolicy(routines));

  const pairingPins = new PairingPinStore(o.tokens.token);
  const pairingUrl = () => resolveReachableWsUrl({ host: effectiveHost, port: server?.port ?? o.port, pushHubUrl: o.push?.hubUrl });
  const mainNodes = nodeConfig ? undefined : createMainNodeStack({ db, bus, sessionsRepo, events, personas, timings: o.nodes });

  const requestShutdown = shutdownTrigger(() => (o.onShutdown ? o.onShutdown() : close()));
  const restart = new RestartCoordinator({ bus, states: () => sessionQueries.list().map((s) => s.state), restart: () => void (o.onRestart ? o.onRestart() : close()) });

  const presence = new Presence();
  const pushStack = o.push ? attachPushStack({ push: o.push, bus, permissions, presence, personas, sessionsRepo, wire: pushWire() }) : undefined;

  const baseRouter = createHubRouter({
    chatsDir,
    personas, userProfile, sessions, sessionQueries, loose, models, runtimes, git, permissions, questions,
    board, evidenceLinks, attachmentFiles, review, gates, arena, debates, terminals, backgroundCommands, evals, routines, connectors, crew,
    reflector, plans, browser, bus, hubOrigin, searchService: search.service, requestShutdown,
    folders, github: o.github, pairingUrl, pairingPins, nodes: mainNodes?.handlersDeps,
    deploy: { restart, launcher: new DeployLauncher({ home }), nodes: mainNodes?.channel, node: nodeConfig ? { main: nodeConfig.main, token: nodeConfig.token } : undefined },
    push: pushStack?.push,
  });
  router = mainNodes ? mainNodes.wrapRouter(baseRouter) : baseRouter;

  const routes: HttpRoute[] = [evidenceLinks.route(), pairRoute(pairingPins), attachmentRoute({ store: attachments, tokens: o.tokens }), attachmentFiles.route(), ...browser.routes];
  if (mainNodes) routes.push(mainNodes.pairRoute, hubBinaryRoute((t) => mainNodes.handlersDeps.repo.authenticate(t)));
  if (pushStack) routes.push(pushStack.route);

  const server = startWsServer(
    {
      router,
      tokens: o.tokens,
      bus,
      events,
      permissions: withRemotePermissions(permissions, mainNodes?.remotePermissions),
      quota,
      presence,
      nodeChannel: mainNodes?.channel,
      routes,
      web: createWebHandler({ webDir: o.webDir, dev: o.webDev, devPort: o.webDevPort }),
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
        commit: BUILD.commit,
        runtimes: () => [...runtimes.names()],
        dispatch: (type, payload, ctx) => baseRouter.dispatch(type, payload, ctx ?? HUMAN_CONTEXT),
        bus,
        heartbeatMs: o.node?.heartbeatMs ?? o.nodeTimings?.heartbeatMs,
        initialReconnectMs: o.node?.initialReconnectMs ?? o.nodeTimings?.initialReconnectMs,
        maxReconnectMs: o.node?.maxReconnectMs ?? o.nodeTimings?.maxReconnectMs,
      })
    : undefined;
  nodeLink?.start();
  if (search.autostart) void search.service.autostart();

  const close = () =>
    closeHub({ archiveSweep, nodeLink, nodeChannel: mainNodes?.channel, routines, sessions, terminals, browsers: browser.browsers, server, db }).finally(() =>
      lock.release(),
    );

  return {
    server, sessions, queries: sessionQueries, board, debates, routines, reflector, plans, bus,
    nodeMode: Boolean(nodeConfig),
    nodeConfig,
    url: `ws://${server.hostname}:${server.port}/ws`,
    createPairing: () => ({ ...pairingUrl(), ...pairingPins.create() }),
    close,
  };
}

export type Hub = ReturnType<typeof createHub>;
