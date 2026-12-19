import { repoHealth } from "../workspace/repo-health.ts";
import type { GateService } from "../gates/gate-service.ts";
import { HARNESS_PATH, HarnessError, type harnessFile } from "../gates/harness.ts";
import type { ArenaService } from "../board/arena-service.ts";
import type { CardReview } from "../board/card-review.ts";
import type { DebateService } from "../debates/debate-service.ts";
import type { BoardService } from "../board/board-service.ts";
import type { EvidenceLinks } from "../board/evidence-links.ts";
import type { PersonaRepository } from "../personas/persona-repository.ts";
import type { Persona } from "../personas/persona.ts";
import type { UserProfileFile } from "../personas/user-profile.ts";
import type { HubPayload } from "../protocol/index.ts";
import type { PermissionBroker } from "../permissions/permission-broker.ts";
import type { SessionService } from "../sessions/session-service.ts";
import type { SessionQueries } from "../sessions/session-queries.ts";
import type { SessionConnectorRegistry } from "../sessions/session-connectors.ts";
import type { CrewTracker } from "../crew/crew-tracker.ts";
import type { FolderBrowser } from "../workspace/folder-browser.ts";
import type { FileSearch } from "../workspace/file-search.ts";
import type { GithubRepos } from "../workspace/github-repos.ts";
import type { ModelCatalog } from "../models/model-catalog.ts";
import type { RuntimeRegistry } from "../runtime/runtime-registry.ts";
import { parseMemoryIndex } from "../personas/persona-memory.ts";
import type { GitChanges } from "../workspace/git-changes.ts";
import type { TerminalService } from "../terminal/terminal-service.ts";
import type { BackgroundCommands } from "../commands/background-commands.ts";
import type { EvalRunner } from "../evals/eval-runner.ts";
import type { RoutineService } from "../routines/routine-service.ts";
import type { MemoryReflector } from "../personas/memory-reflector.ts";
import type { SearxngService } from "../search/searxng-autostart.ts";
import { ApiError, type CommandContext, type HandlerMap } from "./router.ts";

/** Handlers de personas. */
export const personaHandlers = (
  personas: PersonaRepository,
  user: UserProfileFile,
  onChanged: (list: HubPayload<"personas.changed">) => void = () => {},
): HandlerMap => ({
  "persona.memory": ({ personaId }) => {
    const p = personas.get(personaId);
    if (!p) throw new ApiError("not_found", `Persona "${personaId}" not found.`);
    return parseMemoryIndex(p.memoryIndex);
  },
  "personas.list": () => personas.list().map(summary),
  "persona.get": ({ personaId }) => personas.profile(personaId) ?? notFound(personaId),
  "persona.save": ({ profile, create }) => {
    const saved = summary(personas.save(profile, create));
    onChanged(personas.list().map(summary));
    return saved;
  },
  "user.get": () => ({ text: user.read() }),
  "user.save": ({ text }) => void user.write(text),
});

function notFound(personaId: string): never {
  throw new ApiError("not_found", `Persona "${personaId}" not found.`);
}

const summary = (p: Persona) => ({
  id: p.id, name: p.name, role: p.role, model: p.model, runtime: p.runtime, color: p.color, shape: p.shape,
  effort: p.effort ?? null, permissionMode: p.permissionMode, memoryChars: p.memoryIndex.length,
});

/** Handlers de sesiones. */
export const sessionHandlers = (sessions: SessionService, queries: SessionQueries): HandlerMap => ({
  "sessions.list": ({ personaId }) => queries.list(personaId),
  "session.start": (p, { actor, origin }) => sessions.start(p, actor, origin),
  "session.send": ({ sessionId, text, mode, source, attachments }, { actor, origin }) => sessions.send(sessionId, text, mode, actor, origin, source, attachments),
  "session.interrupt": ({ sessionId, text, source }, { actor, origin }) => sessions.interrupt(sessionId, text, actor, origin, source),
  "session.stop": ({ sessionId }, { actor }) => sessions.stop(sessionId, { actor }),
  "session.configure": ({ sessionId, ...patch }, { actor }) => sessions.configure(sessionId, patch, actor),
  "session.commands": ({ sessionId }) => sessions.commands(sessionId),
  "session.history": ({ sessionId, afterSeq, limit }) => queries.history(sessionId, afterSeq, limit),
});

/** Lo que una sesión ha cambiado en su carpeta (git): rama, archivos y diff de cada uno. */
export const changesHandlers = (queries: SessionQueries, git: GitChanges, chatsDir: string): HandlerMap => ({
  "session.changes": ({ sessionId }) => {
    const dir = queries.projectDir(sessionId);
    // `chat`: sesión sin carpeta (la de chats del hub). Lo dice el hub para que los clientes no lo adivinen por la ruta.
    return { ...git.changes(dir), chat: dir === chatsDir || dir.startsWith(`${chatsDir}/`) };
  },
  "session.diff": ({ sessionId, path }) => ({ path, diff: git.diff(queries.projectDir(sessionId), path) }),
});

/** Plan y subagentes de cada sesión (docs/features/plan-y-subagentes.md). */
export const crewHandlers = (crew: Pick<CrewTracker, "get">): HandlerMap => ({
  "session.crew": ({ sessionId }) => crew.get(sessionId),
});

/** MCP de cada sesión en su último arranque (panel Agent → Connectors). */
export const connectorHandlers = (connectors: Pick<SessionConnectorRegistry, "get">): HandlerMap => ({
  "session.connectors": ({ sessionId }) => connectors.get(sessionId),
});

/** Modelos que se pueden elegir (catálogo de la cuenta, o el de reserva). */
export const modelHandlers = (models: ModelCatalog, runtimes: RuntimeRegistry): HandlerMap => ({
  "models.list": () => models.ready(),
  "runtime.usage": async ({ runtime }) => (await runtimes.find(runtime)?.usage?.()) ?? null,
  "runtime.commands": ({ runtime, projectDir }) => runtimes.find(runtime)?.commands?.(projectDir) ?? [],
});

/** Handlers de permisos. */
export const permissionHandlers = (permissions: PermissionBroker): HandlerMap => ({
  "permissions.list": () => permissions.list(),
  "permission.respond": (p) => {
    if (!permissions.respond(p)) throw new ApiError("not_pending", "That permission request is no longer pending.");
  },
});

/** Handlers para elegir el entorno de una sesión: carpetas del equipo y repos de GitHub. */
export const workspaceHandlers = (folders: FolderBrowser, github: GithubRepos, files: FileSearch): HandlerMap => ({
  "fs.list": ({ path, showHidden }) => folders.list(path, showHidden),
  "fs.files": ({ dir, query, limit }) => ({ files: files.search(dir, query, limit) }),
  "fs.health": ({ dir }) => repoHealth(dir),
  "github.repos": () => github.list(),
  "github.clone": ({ repo, parentDir }) => github.clone(repo, parentDir),
});

/** Handlers del kanban. */
export const boardHandlers = (board: BoardService, links: EvidenceLinks, review: CardReview, gates: GateService, arena: ArenaService): HandlerMap => ({
  "board.get": ({ projectDir }) => board.list(projectDir),
  "board.archived": ({ projectDir }) => board.archived(projectDir),
  "card.create": (p) => board.create(p),
  "card.update": ({ cardId, ...patch }) => board.update(cardId, patch),
  "card.archive": ({ cardId, reason }) => board.archive(cardId, reason),
  "card.unarchive": ({ cardId }) => board.unarchive(cardId),
  // → review pasa por los gates del harness (0024): puede quedarse en curso con los gates corriendo.
  "card.move": ({ cardId, to, reason }, { actor }) => (to === "review" ? gates.requestReview(cardId, actor).card : board.move(cardId, to, actor, reason)),
  "card.rerunGate": ({ cardId, gate }) => gates.rerunGate(cardId, gate).card,
  "card.assign": ({ cardId, ...input }) => board.assign(cardId, input),
  "card.comment": ({ cardId, text }, { actor }) => board.comment(cardId, text, actor),
  "evidence.attach": ({ cardId, path, kind }, { actor }) => board.attachEvidence(cardId, { path, kind }, actor),
  "evidence.link": ({ cardId, evidenceId }) => links.link(cardId, evidenceId),
  "verdict.submit": ({ cardId, ...input }, { actor }) => board.submitVerdict(cardId, input, actor),
  "card.review": ({ cardId, personaId }, { actor }) => review.request(cardId, personaId, actor),
  "card.arena.start": ({ cardId, personaIds, judgePersonaId }, { actor }) => arena.open(cardId, personaIds, judgePersonaId, actor),
  "card.arena.promote": ({ cardId, attemptId }, { actor }) => arena.promote(cardId, attemptId, actor),
  "card.arena.discard": ({ cardId }) => arena.discard(cardId),
});

/** Harness de verificación de un proyecto (0024): probarlo y guardarlo. */
export const harnessHandlers = (gates: GateService, file: typeof harnessFile): HandlerMap => ({
  "harness.run": async ({ projectDir, harness }) => {
    const h = harness ?? file.load(projectDir);
    if (!h) throw new HarnessError("not_found", `No ${HARNESS_PATH} in ${projectDir}. Pass a harness to try, or save one.`);
    return gates.tryHarness(projectDir, h);
  },
  "harness.save": ({ projectDir, harness }) => file.save(projectDir, harness),
});

/** Debates en grupo. */
export const debateHandlers = (debates: DebateService): HandlerMap => ({
  "debates.list": () => debates.list(),
  "debate.start": (p, { actor }) => debates.open(p, actor),
  "debate.close": ({ debateId, withOutcome }, { actor }) => debates.close(debateId, withOutcome, actor),
  "debate.steer": ({ debateId, text, extraTurns }, { actor }) => debates.steer(debateId, text, actor, extraTurns),
  "debate.outcome.update": ({ debateId, draft }, ctx) => (humanOnly(ctx), debates.updateOutcome(debateId, draft)),
  "debate.outcome.resolve": ({ debateId, decision }, ctx) => (humanOnly(ctx), debates.resolveOutcome(debateId, decision)),
  "debate.outcome.redraft": ({ debateId }, ctx) => (humanOnly(ctx), debates.redraftOutcome(debateId, ctx.actor)),
});

/** La terminal es una shell completa del equipo: solo para el humano de la app autenticada, nunca para un agente (0032). */
export function humanOnly({ actor }: CommandContext): void {
  if (actor.kind !== "human") throw new ApiError("forbidden", "Only the app can do this.");
}

/** Shells interactivas del equipo del hub. */
export const terminalHandlers = (terminals: TerminalService): HandlerMap => ({
  "terminal.open": ({ terminalId, ...size }, ctx) => (humanOnly(ctx), terminals.attach(size, terminalId)),
  "terminal.input": ({ terminalId, data }, ctx) => (humanOnly(ctx), terminals.write(terminalId, data)),
  "terminal.resize": ({ terminalId, cols, rows }, ctx) => (humanOnly(ctx), terminals.resize(terminalId, cols, rows)),
  "terminal.close": ({ terminalId }, ctx) => (humanOnly(ctx), terminals.close(terminalId)),
});

/** Comandos en segundo plano de los agentes. */
export const commandHandlers = (commands: BackgroundCommands): HandlerMap => ({
  "commands.list": () => commands.list(),
  "command.output": ({ sessionId, commandId }) => commands.output(sessionId, commandId),
  "command.stop": ({ sessionId, commandId }, ctx) => (humanOnly(ctx), commands.stop(sessionId, commandId)),
});

/** Evals A/B de `soul.md` guardados en `<home>/evals`. */
export const evalHandlers = (evals: EvalRunner): HandlerMap => ({
  "evals.run": (req) => evals.run(req),
  "evals.list": ({ personaId }) => evals.list(personaId),
});

/** Rutinas programadas por persona (0036). */
export const routineHandlers = (routines: RoutineService): HandlerMap => ({
  "routines.list": ({ personaId }) => routines.list(personaId),
  "routine.save": ({ routine }) => routines.save(routine),
  "routine.delete": ({ routineId }) => routines.delete(routineId),
  "routine.run": ({ routineId }) => routines.runNow(routineId, "manual"),
  "routine.runs": ({ routineId, limit }) => routines.runs(routineId, limit),
});

/** Propuestas de memoria generadas por el paso reflect (0037). */
export const memoryHandlers = (reflector: MemoryReflector): HandlerMap => ({
  "memory.proposals.list": (f) => reflector.list(f),
  "memory.proposal.resolve": ({ proposalId, decision }, ctx) => (humanOnly(ctx), reflector.resolve(proposalId, decision)),
  "memory.reflect": ({ sessionId }, ctx) => (humanOnly(ctx), reflector.reflect(sessionId)),
});

/** Estado y control de servicios locales: SearXNG y apagado limpio del hub (docs/features/servicios-locales.md). */
export const searchHandlers = (search: SearxngService, requestShutdown: () => void): HandlerMap => ({
  "search.status": () => search.status(),
  "search.control": ({ action }, ctx) => (humanOnly(ctx), search.control(action)),
  "hub.shutdown": (_p, ctx) => {
    humanOnly(ctx);
    requestShutdown();
    return {};
  },
});
