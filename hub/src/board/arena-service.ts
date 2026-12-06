import type { HubBus } from "../hub-events.ts";
import type { Actor, Arena, ArenaAttempt, Card, GateRun, SessionSummary } from "../protocol/index.ts";
import { blindJudge } from "../evals/blind-judge.ts";
import type { Worktree } from "../workspace/worktree-manager.ts";
import type { BoardService } from "./board-service.ts";
import { BoardError } from "./board-service.ts";
import { reviewMaterial, type ChangesSource } from "./review-material.ts";

export type ArenaDeps = {
  board: Pick<BoardService, "get" | "list" | "setArena" | "assign" | "move">;
  sessions: { start(input: { personaId: string; projectDir: string; title: string; text: string; startedBy: "arena" }, actor: Actor): SessionSummary; stop(sessionId: string): void };
  worktrees: { create(repoDir: string, id: string): Worktree; remove(repoDir: string, wt: Worktree): void };
  /** Los gates del harness en [dir]; undefined si el proyecto no tiene harness. */
  gates(dir: string, card: Card): Promise<GateRun | undefined>;
  git: ChangesSource;
  /** Le hace una pregunta a la persona juez y devuelve su respuesta. */
  ask(judgePersonaId: string, prompt: string): Promise<string>;
  /** El juez si no se elige: la persona revisora. */
  defaultJudge(): string | undefined;
  bus: Pick<HubBus, "on">;
  newId?: () => string;
  random?: () => number;
};

const STARTABLE = new Set<Card["status"]>(["backlog", "ready"]);
const RUBRIC = [
  "- Hace lo que pide la tarjeta (y su feature map, si lo hay), sin dejar nada a medias.",
  "- Cambio pequeño y centrado: nada fuera de lo pedido, sin código especulativo.",
  "- Legible y coherente con el código que ya hay.",
].join("\n");

/**
 * Arena best-of-N (0031): 2 o 3 personas hacen la misma tarjeta a la vez, cada una en su worktree. Al acabar
 * cada intento pasan sus gates; cuando acaban todos, un juez los puntúa a ciegas (blindJudge). Tú eliges cuál
 * se queda: su sesión pasa a ser la owner de la tarjeta y los demás intentos se paran y se borran.
 */
export class ArenaService {
  private readonly newId: () => string;

  constructor(private readonly d: ArenaDeps) {
    this.newId = d.newId ?? (() => crypto.randomUUID());
  }

  start(): () => void {
    return this.d.bus.on("session.event", ({ sessionId, event }) => event.kind === "turn_end" && void this.onTurnEnd(sessionId), { deferred: true });
  }

  open(cardId: string, personaIds: string[], judgePersonaId: string | undefined, actor: Actor): Card {
    const card = this.d.board.get(cardId);
    if (!STARTABLE.has(card.status)) throw new BoardError("transition", "An arena starts from a card in Backlog or Ready.");
    if (card.arena && ["running", "judging"].includes(card.arena.status)) throw new BoardError("transition", "This card already has an arena running.");
    const ids = [...new Set(personaIds)];
    if (ids.length < 2 || ids.length > 3) throw new BoardError("invalid", "An arena needs 2 or 3 different personas.");
    const judge = judgePersonaId ?? this.d.defaultJudge();
    if (!judge) throw new BoardError("invalid", "No judge: create a reviewer persona or pick one.");
    const attempts: ArenaAttempt[] = [];
    try {
      for (const personaId of ids) {
        const id = this.newId();
        const wt = this.d.worktrees.create(card.projectDir, id);
        const s = this.d.sessions.start({ personaId, projectDir: wt.dir, title: `Arena: ${card.title}`, text: brief(card), startedBy: "arena" }, actor);
        attempts.push({ id, personaId, sessionId: s.id, dir: wt.dir, branch: wt.branch, status: "working" });
      }
    } catch (err) {
      this.cleanup(card, attempts); // lo que ya arrancó no se queda huérfano
      throw err;
    }
    return this.d.board.setArena(cardId, { status: "running", judgePersonaId: judge, attempts });
  }

  /** Se queda con un intento: su sesión pasa a owner y la tarjeta entra en curso; el resto se borra. */
  promote(cardId: string, attemptId: string, actor: Actor): Card {
    const card = this.d.board.get(cardId);
    const arena = card.arena;
    const winner = arena?.attempts.find((a) => a.id === attemptId);
    if (!arena || !winner || ["promoted", "discarded"].includes(arena.status)) throw new BoardError("not_found", "No open arena attempt with that id.");
    this.cleanup(card, arena.attempts.filter((a) => a.id !== attemptId));
    this.d.board.setArena(cardId, { ...arena, status: "promoted", promotedId: attemptId });
    this.d.board.assign(cardId, { ownerSessionId: winner.sessionId, assignees: [winner.personaId] });
    if (card.status === "backlog") this.d.board.move(cardId, "ready", actor);
    return this.d.board.move(cardId, "in_progress", actor);
  }

  discard(cardId: string): Card {
    const card = this.d.board.get(cardId);
    if (!card.arena || ["promoted", "discarded"].includes(card.arena.status)) throw new BoardError("not_found", "This card has no open arena.");
    this.cleanup(card, card.arena.attempts);
    return this.d.board.setArena(cardId, { ...card.arena, status: "discarded" });
  }

  /** El turno de un intento acabó: sus gates y su diff; si era el último, el juicio. */
  async onTurnEnd(sessionId: string): Promise<void> {
    const card = this.d.board.list().find((c) => c.arena?.status === "running" && c.arena.attempts.some((a) => a.sessionId === sessionId && a.status === "working"));
    if (!card) return;
    const attempt = card.arena!.attempts.find((a) => a.sessionId === sessionId)!;
    const gateRun = await this.d.gates(attempt.dir, card).catch(() => undefined);
    const files = this.d.git.changes(attempt.dir).files.filter((f) => !f.path.startsWith(".potion/"));
    const added = files.reduce((n, f) => n + f.added, 0);
    const removed = files.reduce((n, f) => n + f.removed, 0);
    const arena = this.patch(card.id, attempt.id, { status: "done", gateRun, added, removed });
    if (arena?.status === "running" && arena.attempts.every((a) => a.status === "done")) await this.judge(card.id);
  }

  private async judge(cardId: string): Promise<void> {
    const card = this.d.board.get(cardId);
    const arena = card.arena!;
    // Lo que ya decidió un comando no lo juzga un LLM: solo compiten los intentos con gates en verde (o sin harness).
    const eligible = arena.attempts.filter((a) => !a.gateRun || a.gateRun.status === "passed");
    const red = { reason: "Gates failed: not judged." };
    if (eligible.length < 2) {
      const only = eligible[0];
      const attempts = arena.attempts.map((a) => (a === only ? { ...a, reason: "The only attempt whose gates passed." } : { ...a, ...red }));
      // Sin juez no hay `error` (las apps lo pintan como "The judge didn't answer"): la cabecera lo deduce de los gates.
      this.d.board.setArena(cardId, { ...arena, status: "decided", attempts, winnerId: only?.id });
      return;
    }
    this.d.board.setArena(cardId, { ...arena, status: "judging" });
    try {
      const judged = await blindJudge((prompt) => this.d.ask(arena.judgePersonaId, prompt), {
        rubric: RUBRIC,
        task: `${card.title}\n\n${card.body}`,
        outputs: eligible.map((a) => `${gatesLine(a.gateRun)}\n\n${reviewMaterial(card, a.dir, this.d.git)}`),
        random: this.d.random,
      });
      const attempts = arena.attempts.map((a) => {
        const i = eligible.indexOf(a);
        return i < 0 ? { ...a, ...red } : { ...a, ...judged.scores[i]! };
      });
      const winnerId = judged.winner === "tie" ? undefined : eligible[judged.winner]!.id;
      this.d.board.setArena(cardId, { ...arena, status: "decided", attempts, winnerId });
    } catch (err) {
      // Sin juicio también se puede elegir: los gates y el diff están a la vista.
      this.d.board.setArena(cardId, { ...arena, status: "decided", error: (err as Error).message });
    }
  }

  /** Cambia un intento sobre la tarjeta tal como está ahora (otros intentos pueden haber acabado mientras). */
  private patch(cardId: string, attemptId: string, change: Partial<ArenaAttempt>): Arena | undefined {
    const arena = this.d.board.get(cardId).arena;
    if (!arena) return undefined;
    const next = { ...arena, attempts: arena.attempts.map((a) => (a.id === attemptId ? { ...a, ...change } : a)) };
    return this.d.board.setArena(cardId, next).arena;
  }

  private cleanup(card: Card, attempts: Pick<ArenaAttempt, "sessionId" | "dir" | "branch">[]): void {
    for (const a of attempts) {
      try {
        this.d.sessions.stop(a.sessionId);
      } catch {
        // ya parada
      }
      this.d.worktrees.remove(card.projectDir, { dir: a.dir, branch: a.branch });
    }
  }
}

/** Lo que recibe cada persona de la arena: la tarjeta, sin decirle que compite (como en las evals). */
export function brief(card: Card): string {
  return [
    `Implement this task in the current folder (a git worktree just for you).`,
    `## ${card.title}`,
    card.body,
    card.feature ? `Feature map: docs/features/${card.feature}.md` : "",
    // Los gates los corre el hub al acabar el turno: correrlos aquí solo pediría permisos de más.
    "Keep the change small and focused. When you finish, the project's checks (.potion/harness.json) run on their own, so you don't need to run them. End with a short summary of what you changed.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

function gatesLine(run: GateRun | undefined): string {
  if (!run) return "## Gates\n(el proyecto no tiene harness)";
  return `## Gates: ${run.status}\n${run.steps.map((s) => `- ${s.name}: ${s.status}`).join("\n")}`;
}
