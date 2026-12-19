import { browserHandlers } from "./browser-handlers.ts";
import { boardHandlers, changesHandlers, connectorHandlers, crewHandlers, debateHandlers, evalHandlers, harnessHandlers, memoryHandlers, modelHandlers, personaHandlers, permissionHandlers, routineHandlers, searchHandlers, sessionHandlers, commandHandlers, terminalHandlers, workspaceHandlers } from "./handlers.ts";
import { looseHandlers } from "./loose-handlers.ts";
import { deployHandlers, type DeployHandlersDeps } from "./deploy-handlers.ts";
import { nodeHandlers, type NodeHandlersDeps } from "../nodes/node-handlers.ts";
import { planHandlers } from "./plan-handlers.ts";
import { questionHandlers } from "./question-handlers.ts";
import { Router } from "./router.ts";
import type { ArenaService } from "../board/arena-service.ts";
import type { BoardService } from "../board/board-service.ts";
import type { CardReview } from "../board/card-review.ts";
import type { SessionConnectorRegistry } from "../sessions/session-connectors.ts";
import type { CrewTracker } from "../crew/crew-tracker.ts";
import type { EvidenceLinks } from "../board/evidence-links.ts";
import { attachmentHandlers } from "../attachments/attachment-links.ts";
import type { SignedFileLinks } from "../shared/signed-file-links.ts";
import type { createBrowserModule } from "../browser/browser-module.ts";
import type { DebateService } from "../debates/debate-service.ts";
import type { EvalRunner } from "../evals/eval-runner.ts";
import type { GateService } from "../gates/gate-service.ts";
import { harnessFile } from "../gates/harness.ts";
import type { HubBus } from "../hub-events.ts";
import type { LooseSessionService } from "../loose/loose-session-service.ts";
import type { ModelCatalog } from "../models/model-catalog.ts";
import type { PairingPinStore } from "../pairing/pairing-pin.ts";
import type { PermissionBroker } from "../permissions/permission-broker.ts";
import type { MemoryReflector } from "../personas/memory-reflector.ts";
import type { PersonaRepository } from "../personas/persona-repository.ts";
import type { UserProfileFile } from "../personas/user-profile.ts";
import type { startPlanReviews } from "../plans/plan-reviews.ts";
import type { createQuestions } from "../questions/create-questions.ts";
import type { RoutineService } from "../routines/routine-service.ts";
import type { RuntimeRegistry } from "../runtime/runtime-registry.ts";
import type { SearxngService } from "../search/searxng-autostart.ts";
import type { SessionQueries } from "../sessions/session-queries.ts";
import type { SessionService } from "../sessions/session-service.ts";
import type { BackgroundCommands } from "../commands/background-commands.ts";
import type { TerminalService } from "../terminal/terminal-service.ts";
import { FileSearch } from "../workspace/file-search.ts";
import { pushHandlers, type PushHandlersDeps } from "../push/push-handlers.ts";
import { FolderBrowser } from "../workspace/folder-browser.ts";
import type { GitChanges } from "../workspace/git-changes.ts";
import { GithubRepos } from "../workspace/github-repos.ts";

export type HubRouterDeps = {
  personas: PersonaRepository;
  userProfile: UserProfileFile;
  sessions: SessionService;
  sessionQueries: SessionQueries;
  loose: LooseSessionService;
  models: ModelCatalog;
  runtimes: RuntimeRegistry;
  git: GitChanges;
  permissions: PermissionBroker;
  questions: ReturnType<typeof createQuestions>;
  board: BoardService;
  evidenceLinks: EvidenceLinks;
  /** Enlaces firmados a los adjuntos (`attachment.link`); sin esto no hay miniaturas. */
  attachmentFiles?: SignedFileLinks;
  review: CardReview;
  gates: GateService;
  arena: ArenaService;
  debates: DebateService;
  terminals: TerminalService;
  backgroundCommands: BackgroundCommands;
  evals: EvalRunner;
  routines: RoutineService;
  reflector: MemoryReflector;
  plans: ReturnType<typeof startPlanReviews>;
  browser: ReturnType<typeof createBrowserModule>;
  bus: HubBus;
  hubOrigin: () => string;
  searchService: SearxngService;
  requestShutdown: () => void;
  folders?: FolderBrowser;
  github?: GithubRepos;
  pairingUrl: () => { wsUrl: string };
  pairingPins: PairingPinStore;
  /** Gestión de nodos (presente en el hub principal). */
  nodes?: NodeHandlersDeps;
  /** Carpeta de las sesiones sin entorno (`<POTION_HOME>/chats`). */
  chatsDir: string;
  connectors: SessionConnectorRegistry;
  crew: CrewTracker;
  deploy: DeployHandlersDeps;
  /** Push por WebSocket (0052): test/status/register/unregister. Sin esto no hay `push.*`. */
  push?: PushHandlersDeps;
};

/** Construye el router WebSocket/MCP con todos los módulos del hub. */
export function createHubRouter(d: HubRouterDeps): Router {
  const router = new Router()
    .register(personaHandlers(d.personas, d.userProfile, (list) => d.bus.emit("personas.changed", list)))
    .register(sessionHandlers(d.sessions, d.sessionQueries))
    .register(looseHandlers(d.loose))
    .register(modelHandlers(d.models, d.runtimes))
    .register(changesHandlers(d.sessionQueries, d.git, d.chatsDir))
    .register(connectorHandlers(d.connectors))
    .register(crewHandlers(d.crew))
    .register(deployHandlers(d.deploy))
    .register(permissionHandlers(d.permissions))
    .register(questionHandlers(d.questions))
    .register(boardHandlers(d.board, d.evidenceLinks, d.review, d.gates, d.arena))
    .register(harnessHandlers(d.gates, harnessFile))
    .register(debateHandlers(d.debates))
    .register(terminalHandlers(d.terminals))
    .register(commandHandlers(d.backgroundCommands))
    .register(evalHandlers(d.evals))
    .register(routineHandlers(d.routines))
    .register(memoryHandlers(d.reflector))
    .register(planHandlers(d.plans))
    .register(browserHandlers({ ...d.browser, bus: d.bus, origin: d.hubOrigin }))
    .register(searchHandlers(d.searchService, d.requestShutdown))
    .register(workspaceHandlers(d.folders ?? new FolderBrowser(), d.github ?? new GithubRepos(), new FileSearch()))
    .register({ "pairing.info": () => ({ wsUrl: d.pairingUrl().wsUrl, ...d.pairingPins.create() }) });
  if (d.attachmentFiles) router.register(attachmentHandlers(d.attachmentFiles));
  if (d.push) router.register(pushHandlers(d.push));
  if (d.nodes) router.register(nodeHandlers(d.nodes));
  return router;
}
