import { randomBytes } from "node:crypto";
import { join } from "node:path";
import type { Database } from "bun:sqlite";
import type { Router } from "./api/router.ts";
import type { HubOptions, NodeChannelTimings } from "./app-options.ts";
import { ArenaService } from "./board/arena-service.ts";
import { startArchiveSweep } from "./board/archive-sweep.ts";
import { BoardService } from "./board/board-service.ts";
import { CardReview } from "./board/card-review.ts";
import { ReviewAutoStarter } from "./board/review-auto.ts";
import { EvidenceLinks } from "./board/evidence-links.ts";
import { verdictFeedback } from "./board/verdict-feedback.ts";
import { DebateService } from "./debates/debate-service.ts";
import { askPersona, EvalRunner } from "./evals/eval-runner.ts";
import { bunSpawn } from "./gates/gate-runner.ts";
import { GateService } from "./gates/gate-service.ts";
import { harnessFile } from "./gates/harness.ts";
import { isCleanVsMain, worktreeHead, hasUncommittedChanges } from "./gates/worktree-guard.ts";
import { workspaceFingerprint } from "./gates/workspace-fingerprint.ts";
import type { HubBus } from "./hub-events.ts";
import { NodeChannel } from "./nodes/node-channel.ts";
import type { Card } from "./protocol/index.ts";
import { NodeForwarder } from "./nodes/node-forwarder.ts";
import { nodePairRoute } from "./nodes/node-pairing.ts";
import { NodeRepository } from "./nodes/node-repository.ts";
import { RemotePermissions } from "./nodes/remote-permissions.ts";
import { RemoteSessionMirror } from "./nodes/remote-session-mirror.ts";
import { PairingPinStore } from "./pairing/pairing-pin.ts";
import { MemoryReflector } from "./personas/memory-reflector.ts";
import type { PersonaRepository } from "./personas/persona-repository.ts";
import type { RoleRepository } from "./roles/role-repository.ts";
import { RoutineService } from "./routines/routine-service.ts";
import type { RuntimeRegistry } from "./runtime/runtime-registry.ts";
import type { SessionQueries } from "./sessions/session-queries.ts";
import type { SessionService } from "./sessions/session-service.ts";
import { firstUserText, SessionTitler } from "./sessions/session-titler.ts";
import { runCommand } from "./shared/run-command.ts";
import { CardRepository } from "./store/card-repository.ts";
import { DebateRepository } from "./store/debate-repository.ts";
import type { EventRepository } from "./store/event-repository.ts";
import { MemoryProposalRepository } from "./store/memory-proposal-repository.ts";
import { RoutineRepository } from "./store/routine-repository.ts";
import type { SessionRepository } from "./store/session-repository.ts";
import type { GitChanges } from "./workspace/git-changes.ts";
import type { WorktreeManager } from "./workspace/worktree-manager.ts";

export type BoardStackDeps = {
  db: Database;
  home: string;
  bus: HubBus;
  personas: PersonaRepository;
  roles: RoleRepository;
  runtimes: RuntimeRegistry;
  sessionsRepo: SessionRepository;
  sessions: SessionService;
  sessionQueries: SessionQueries;
  worktrees: WorktreeManager;
  git: GitChanges;
  gateSpawn: HubOptions["gateSpawn"];
  /** Días en done antes del barrido automático de archivo (por defecto 7). */
  archiveAfterDays?: number;
};

/** Tablero, gates de verificación, revisión de tarjetas, arena y enlaces de evidencia. */
export function createBoardStack(d: BoardStackDeps) {
  /** Carpeta donde trabajó el owner de la tarjeta (su worktree), o la del proyecto si no tiene. */
  const workDirOf = (card: Card): string => {
    try {
      return card.ownerSessionId ? d.sessionQueries.projectDir(card.ownerSessionId) : card.projectDir;
    } catch {
      return card.projectDir; // la sesión ya no existe
    }
  };
  const board = new BoardService({
    cards: new CardRepository(d.db),
    sessions: { exists: (id) => d.sessionsRepo.get(id) !== null },
    personas: { exists: (id) => d.personas.get(id) !== null },
    evidenceRoots: [d.home],
    bus: d.bus,
    gates: { check: (card, actor, to) => gates.check(card, actor, to) },
    fingerprint: (card) => workspaceFingerprint(workDirOf(card), runCommand),
  });
  /** Encola un mensaje para el worker de una tarjeta (gate que falla, FAIL del revisor). */
  const tellOwner = (sessionId: string, text: string, topic: "gate" | "verdict") => {
    try {
      d.sessions.notify(sessionId, text, topic);
    } catch (err) {
      console.error(`[board] no se pudo avisar a la sesión ${sessionId}:`, (err as Error).message);
    }
  };
  const gates = new GateService({
    board,
    workDir: workDirOf,
    harness: harnessFile,
    spawn: d.gateSpawn ?? bunSpawn,
    fingerprint: (dir) => workspaceFingerprint(dir, runCommand),
    head: (dir) => worktreeHead(dir, runCommand),
    dirty: (dir) => hasUncommittedChanges(dir, runCommand),
    isClean: (dir) => isCleanVsMain(dir, runCommand),
    tellOwner,
    evidenceDir: join(d.home, "evidence", "gates"),
  });
  d.bus.on("session.event", ({ sessionId, event }) => event.kind === "turn_end" && void gates.onTurnEnd(sessionId), { deferred: true });
  verdictFeedback(d.bus, tellOwner);
  const review = new CardReview({
    board,
    sessions: { start: (i, a) => d.sessions.start(i, a), projectDir: (id) => d.sessionQueries.projectDir(id) },
    git: d.git,
    bus: d.bus,
  });
  review.start();
  new ReviewAutoStarter({
    bus: d.bus,
    board,
    review,
    personas: d.personas,
    sessions: d.sessionsRepo,
    parents: d.sessions,
  }).start();
  const arena = new ArenaService({
    board,
    sessions: { start: (i, a) => d.sessions.start(i, a), stop: (id) => d.sessions.stop(id) },
    worktrees: d.worktrees,
    gates: (dir, card) => gates.probe(card, dir),
    git: d.git,
    ask: (judgeId, prompt) => askPersona(d.personas.get(judgeId), prompt, d.runtimes, d.roles),
    defaultJudge: () => d.personas.list().find((p) => p.role === "revisor")?.id,
    bus: d.bus,
  });
  arena.start();
  // ponytail: secreto por proceso; al reiniciar el hub caducan los enlaces (duran 15 min de todos modos).
  const evidenceLinks = new EvidenceLinks({ board, secret: randomBytes(32).toString("hex") });
  // Barrido de archivo al arrancar: las done con más de `archiveAfterDays` días salen del tablero.
  const afterDays = d.archiveAfterDays ?? 7;
  board.sweepArchivable(afterDays);
  // …y cada hora: un hub encendido archiva sin esperar un reinicio (decisión del FAIL de Gum).
  const archiveSweep = startArchiveSweep(board, afterDays);
  return { board, gates, review, arena, evidenceLinks, archiveSweep };
}

export type TeamServicesDeps = {
  db: Database;
  home: string;
  bus: HubBus;
  personas: PersonaRepository;
  roles: RoleRepository;
  runtimes: RuntimeRegistry;
  sessionsRepo: SessionRepository;
  sessions: SessionService;
  sessionQueries: SessionQueries;
  board: BoardService;
  titleModels: HubOptions["titleModels"];
  reflectAsk: HubOptions["reflectAsk"];
};

/** Titulador de sesiones, evals, debates, rutinas programadas y reflector de memoria. */
export function createTeamServices(d: TeamServicesDeps) {
  const titler = new SessionTitler({
    sessions: d.sessionsRepo,
    runtimes: d.runtimes,
    personas: d.personas,
    firstMessage: (id) => firstUserText(d.sessionQueries.history(id)),
    bus: d.bus,
    models: d.titleModels ?? [],
  });
  d.bus.on("session.event", ({ sessionId, event }) => event.kind === "turn_end" && void titler.onTurnEnd(sessionId), { deferred: true });
  const evals = new EvalRunner({ personas: d.personas, roles: d.roles, runtimes: d.runtimes, storeDir: join(d.home, "evals") });
  const debates = new DebateService({
    sessions: { start: (i, a) => d.sessions.start(i, a), notify: (id, text) => d.sessions.notify(id, text, "debate") },
    members: (ids) => ids.flatMap((id) => d.personas.get(id) ?? []).map((p) => ({ id: p.id, name: p.name, role: p.role })),
    bus: d.bus,
    store: new DebateRepository(d.db),
    cards: d.board,
  });
  debates.start();
  const routines = new RoutineService({
    store: new RoutineRepository(d.db),
    personas: { exists: (id) => d.personas.get(id) !== null },
    sessions: { start: (i, a) => d.sessions.start(i, a) },
    bus: d.bus,
  });
  routines.start();
  const reflector = new MemoryReflector({
    store: new MemoryProposalRepository(d.db),
    personas: d.personas,
    sessions: d.sessionsRepo,
    history: (id) => d.sessionQueries.history(id),
    runtimes: d.runtimes,
    bus: d.bus,
    models: d.titleModels ?? (d.reflectAsk ? [{ runtime: "claude", model: "haiku" }] : []),
    ask: d.reflectAsk,
  });
  d.bus.on("session.status", ({ sessionId, state }) => state === "stopped" && void reflector.onSessionStopped(sessionId), { deferred: true });
  return { evals, debates, routines, reflector };
}

export type MainNodeStackDeps = {
  db: Database;
  bus: HubBus;
  sessionsRepo: SessionRepository;
  events: EventRepository;
  personas: PersonaRepository;
  timings?: NodeChannelTimings;
};

/** Pila de nodos del hub principal: repositorio, PINs propios, canal `/node`, espejo, permisos y reenvío. */
export function createMainNodeStack(d: MainNodeStackDeps) {
  const repo = new NodeRepository(d.db);
  const pins = new PairingPinStore();
  const remotePermissions = new RemotePermissions(d.bus, (id) => d.personas.get(id)?.name);
  const mirror = new RemoteSessionMirror(d.sessionsRepo, d.events, d.bus);
  const channel = new NodeChannel({
    repo,
    bus: d.bus,
    ...d.timings,
    onBusEvent(nodeId, nodeName, type, payload) {
      if (type === "session.event") mirror.onSessionEvent(nodeId, payload);
      else if (type === "session.status") mirror.onSessionStatus(nodeId, payload);
      else if (type === "permission.requested") remotePermissions.onPermissionRequested(nodeId, nodeName, payload);
      else if (type === "permission.resolved") remotePermissions.onPermissionResolved(nodeId, payload);
      else if (type === "questions.changed") remotePermissions.onQuestionsChanged(nodeId, payload);
    },
  });
  return {
    repo,
    pins,
    channel,
    remotePermissions,
    mirror,
    handlersDeps: { repo, pins, channel, remotePermissions },
    pairRoute: nodePairRoute(pins, repo, () => channel.emitChanged()),
    wrapRouter: (inner: Pick<Router, "dispatch">) =>
      new NodeForwarder({ inner, channel, sessions: d.sessionsRepo, mirror, remotePermissions, bus: d.bus, fanoutTimeoutMs: d.timings?.fanoutTimeoutMs }),
  };
}
