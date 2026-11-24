import type { Actor, Card, GateStep } from "../protocol/index.ts";
import type { BoardService } from "../board/board-service.ts";
import { BoardError } from "../board/board-service.ts";
import { canMove, gatesPassed, type RuleResult } from "../board/card-rules.ts";
import { runGates, type Spawn } from "./gate-runner.ts";
import type { Harness } from "./harness.ts";

export type GateServiceDeps = {
  board: Pick<BoardService, "get" | "move" | "setGateRun" | "comment">;
  /** Carpeta donde trabajó el owner de la tarjeta (su worktree), o la del proyecto si no tiene. */
  workDir(card: Card): string;
  harness: { load(dir: string): Harness | null };
  spawn: Spawn;
  fingerprint(dir: string): string | undefined;
  /** Devuelve el fallo al worker en su siguiente turno. */
  tellOwner(sessionId: string, text: string): void;
  now?: () => number;
};

const HUB: Actor = { kind: "human" };

/**
 * Gates deterministas antes de la revisión (0024). Pedir review lanza los comandos del harness en la
 * carpeta del owner; si pasan, la tarjeta entra en review; si no, se queda en curso y el worker recibe
 * la salida del que falló. El revisor (un LLM) no decide si compila.
 */
export class GateService {
  private readonly now: () => number;
  private readonly running = new Set<string>();

  constructor(private readonly d: GateServiceDeps) {
    this.now = d.now ?? Date.now;
  }

  /** La regla de "→ review" para BoardService: sin harness, nada que exigir. */
  check(card: Card): RuleResult {
    const dir = this.d.workDir(card);
    if (!this.harnessFor(card, dir)) return { ok: true };
    return gatesPassed(card, this.d.fingerprint(dir));
  }

  /**
   * Mover a review pasa por aquí. Si ya pasó para este estado (o no hay harness), mueve; si no, lanza
   * los gates y devuelve la tarjeta con `gateRun` en marcha. `done` se resuelve al acabar (para tests).
   */
  requestReview(cardId: string, actor: Actor): { card: Card; done: Promise<void> } {
    const card = this.d.board.get(cardId);
    if (this.check(card).ok) return { card: this.d.board.move(cardId, "review", actor), done: Promise.resolve() };
    const flow = canMove(card, "review", actor); // primero, que el salto sea válido (p. ej. no desde backlog)
    if (!flow.ok) throw new BoardError(flow.code, flow.reason);
    if (this.running.has(cardId)) return { card, done: Promise.resolve() };
    const dir = this.d.workDir(card);
    const harness = this.harnessFor(card, dir)!;
    const startedAt = this.now();
    this.running.add(cardId);
    const started = this.d.board.setGateRun(cardId, { status: "running", steps: harness.gates.map((g) => ({ name: g.name, status: "pending" })), startedAt });
    const done = this.run(started, dir, harness, actor, startedAt).finally(() => this.running.delete(cardId));
    return { card: started, done };
  }

  /** Para `harness_run`: prueba un harness (el propuesto o el guardado) sin tocar ninguna tarjeta. */
  async tryHarness(dir: string, harness: Harness): Promise<{ passed: boolean; steps: GateStep[] }> {
    return runGates(harness, dir, this.d.spawn, () => {}, this.now);
  }

  private async run(card: Card, dir: string, harness: Harness, actor: Actor, startedAt: number): Promise<void> {
    const fingerprint = this.d.fingerprint(dir); // el estado que se va a probar
    const result = await runGates(harness, dir, this.d.spawn, (steps) => this.d.board.setGateRun(card.id, { status: "running", steps, startedAt }), this.now);
    const status = result.passed ? "passed" : "failed";
    this.d.board.setGateRun(card.id, { status, steps: result.steps, fingerprint, startedAt, finishedAt: this.now() });
    if (result.passed) {
      try {
        this.d.board.move(card.id, "review", actor);
      } catch (err) {
        // P. ej. el código cambió mientras corrían: se queda en curso y se dice por qué.
        this.d.board.comment(card.id, `Gates passed, but the card couldn't move to review: ${(err as Error).message}`, HUB);
      }
      return;
    }
    const failed = result.steps.find((s) => s.status === "failed")!;
    this.d.board.comment(card.id, `Gate "${failed.name}" failed. The card stays in progress.`, HUB);
    if (card.ownerSessionId) this.d.tellOwner(card.ownerSessionId, failurePrompt(card, failed));
  }

  private harnessFor(card: Card, dir: string): Harness | null {
    return this.d.harness.load(dir) ?? (dir === card.projectDir ? null : this.d.harness.load(card.projectDir));
  }
}

/** Lo que recibe el worker cuando un gate falla: qué tarjeta, qué gate y el final de la salida. */
export function failurePrompt(card: Card, step: GateStep): string {
  return [
    `The gate "${step.name}" failed when card ${card.id} «${card.title}» asked for review. The card stays in progress.`,
    "Fix it and move the card to review again (that reruns the gates). End of its output:",
    "```\n" + (step.output ?? "(no output)") + "\n```",
  ].join("\n\n");
}
