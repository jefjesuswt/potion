import type { Actor, Card, CardStatus, GateRun, GateStage, GateStep } from "../protocol/index.ts";
import type { BoardService } from "../board/board-service.ts";
import { BoardError } from "../board/board-service.ts";
import { canMove, gatesPassed, unaddressedFail, type RuleResult } from "../board/card-rules.ts";
import { GateEvidenceLog } from "./gate-evidence-log.ts";
import { runGates, type Spawn } from "./gate-runner.ts";
import type { Harness } from "./harness.ts";
import { ensureDepsLinked } from "../workspace/js-deps.ts";

export type GateServiceDeps = {
  board: Pick<BoardService, "get" | "list" | "move" | "setGateRun" | "comment" | "attachEvidence" | "removeEvidence">;
  /** Carpeta donde trabajó el owner de la tarjeta (su worktree), o la del proyecto si no tiene. */
  workDir(card: Card): string;
  harness: { load(dir: string): Harness | null };
  spawn: Spawn;
  fingerprint(dir: string): string | undefined;
  /** Commit sobre el que corren los gates (para que el revisor lo compare con el PR). */
  head?: (dir: string) => string | undefined;
  /** Si había cambios sin confirmar al correr (el HEAD coincide con el PR pero se probó más código). */
  dirty?: (dir: string) => boolean | undefined;
  /**
   * true si la carpeta no tiene cambios respecto a origin/main (los gates probarían main):
   * pedir review se rechaza. Ausente o undefined = no se sabe, no bloquea.
   */
  isClean?: (dir: string) => boolean | undefined;
  /** Devuelve el fallo al worker en su siguiente turno. */
  tellOwner(sessionId: string, text: string, topic: "gate"): void;
  /** Dónde se guardan los logs de gates (fallos y pasadas verdes) como evidencia de la tarjeta (dentro de ~/.potion). */
  evidenceDir: string;
  now?: () => number;
};

const HUB: Actor = { kind: "human" };

/** Fallos seguidos tras los que los gates de fin de turno dejan de correr solos: el worker no avanza. */
export const MAX_TURN_FAILURES = 3;

export { MAX_PASSED_LOGS } from "./gate-evidence-log.ts";

const NO_HARNESS = "This project has no gates (.potion/harness.json): nothing ran the code, so only a person can mark it verified.";

/**
 * Gates deterministas (0024). Pedir review lanza todos los comandos del harness en la carpeta del owner;
 * si pasan, la tarjeta entra en review; si no, se queda en curso y el worker recibe la salida del que
 * falló. Al acabar cada turno del worker corren los gates con `on: ["turn"]`, si el código cambió.
 * El revisor (un LLM) no decide si compila.
 */
export class GateService {
  private readonly now: () => number;
  private readonly running = new Set<string>();
  private readonly evidence: GateEvidenceLog;

  constructor(private readonly d: GateServiceDeps) {
    this.now = d.now ?? Date.now;
    this.evidence = new GateEvidenceLog(d.board, d.evidenceDir);
  }

  /** La regla de "→ review" y "→ verified" para BoardService. Sin harness, `needs_human` (ver gateWaived). */
  check(card: Card, actor?: Actor, to?: CardStatus): RuleResult {
    const dir = this.d.workDir(card);
    if (!this.harnessFor(card)) return { ok: false, code: "needs_human", reason: NO_HARNESS };
    const fingerprint = this.d.fingerprint(dir);
    const unaddressed = unaddressedFail(card, fingerprint);
    if (!unaddressed.ok) return unaddressed;
    return gatesPassed(card, fingerprint, actor, to);
  }

  /**
   * Mover a review pasa por aquí. Si ya pasó para este estado (o no hay harness), mueve; si no, lanza
   * los gates y devuelve la tarjeta con `gateRun` en marcha. `done` se resuelve al acabar (para tests).
   */
  requestReview(cardId: string, actor: Actor): { card: Card; done: Promise<void> } {
    const card = this.d.board.get(cardId);
    const harness = this.harnessFor(card);
    // Un FAIL sin atender se rechaza en el acto: sin cambios no hay nada que volver a pasar.
    const dir = this.d.workDir(card);
    const unaddressed = unaddressedFail(card, this.d.fingerprint(dir));
    if (!unaddressed.ok) throw new BoardError(unaddressed.code, unaddressed.reason);
    if (!harness || this.check(card, actor, "review").ok) return { card: this.d.board.move(cardId, "review", actor), done: Promise.resolve() };
    const flow = canMove(card, "review", actor); // primero, que el salto sea válido (p. ej. no desde backlog)
    if (!flow.ok) throw new BoardError(flow.code, flow.reason);
    if (this.running.has(cardId)) return { card, done: Promise.resolve() };
    if (this.d.isClean?.(dir)) {
      throw new BoardError("needs_gates", `Los gates correrían sobre main sin tu cambio: trabaja en ${dir}`);
    }
    return this.launch(card, dir, harness, "review", actor);
  }

  /**
   * Al acabar un turno de [sessionId]: los gates "turn" de las tarjetas en curso que lleva, si el código
   * cambió desde la última pasada. Tras [MAX_TURN_FAILURES] fallos seguidos paran hasta la próxima review.
   */
  onTurnEnd(sessionId: string): Promise<void>[] {
    return this.d.board
      .list()
      .filter((c) => c.ownerSessionId === sessionId && c.status === "in_progress" && !this.running.has(c.id))
      .filter((c) => (c.gateFailures ?? 0) < MAX_TURN_FAILURES)
      .flatMap((card) => {
        const dir = this.d.workDir(card);
        const gates = this.harnessFor(card)?.gates.filter((g) => g.on.includes("turn")) ?? [];
        if (!gates.length) return [];
        const fingerprint = this.d.fingerprint(dir);
        if (fingerprint && card.gateRun?.fingerprint === fingerprint) return []; // nada cambió
        return [this.launch(card, dir, { gates }, "turn", HUB).done];
      });
  }

  /** Vuelve a correr un solo gate de la tarjeta (desde la UI). No la mueve: review exige la pasada completa. */
  rerunGate(cardId: string, name: string): { card: Card; done: Promise<void> } {
    const card = this.d.board.get(cardId);
    if (this.running.has(cardId)) throw new BoardError("transition", "The gates are already running for this card.");
    const dir = this.d.workDir(card);
    const gate = this.harnessFor(card)?.gates.find((g) => g.name === name);
    if (!gate) throw new BoardError("not_found", `The harness has no gate named "${name}".`);
    return this.launch(card, dir, { gates: [gate] }, "review", HUB, name);
  }

  /** Para `harness_run`: prueba un harness (el propuesto o el guardado) sin tocar ninguna tarjeta. */
  async tryHarness(dir: string, harness: Harness): Promise<{ passed: boolean; steps: GateStep[] }> {
    const { passed, steps } = await runGates(harness, dir, this.d.spawn, () => {}, this.now);
    return { passed, steps };
  }

  /** Los gates completos en [dir] sin tocar la tarjeta (los intentos de la arena). undefined si no hay harness. */
  async probe(card: Card, dir: string): Promise<GateRun | undefined> {
    const harness = this.harnessFor(card);
    if (!harness) return undefined;
    const startedAt = this.now();
    const r = await runGates(harness, dir, this.d.spawn, () => {}, this.now, cardEnv(card));
    return { status: r.passed ? "passed" : "failed", stage: "review", steps: r.steps, fingerprint: this.d.fingerprint(dir), head: this.d.head?.(dir), dirty: this.d.dirty?.(dir), startedAt, finishedAt: this.now() };
  }

  private launch(card: Card, dir: string, harness: Harness, stage: GateStage, actor: Actor, only?: string): { card: Card; done: Promise<void> } {
    const startedAt = this.now();
    this.running.add(card.id);
    const steps: GateStep[] = harness.gates.map((g) => ({ name: g.name, status: "pending" }));
    const started = this.d.board.setGateRun(card.id, { status: "running", stage, only, steps, startedAt });
    const done = this.run(started, dir, harness, { stage, only }, actor, startedAt).finally(() => this.running.delete(card.id));
    return { card: started, done };
  }

  private async run(card: Card, dir: string, harness: Harness, kind: { stage: GateStage; only?: string }, actor: Actor, startedAt: number): Promise<void> {
    const { stage, only } = kind;
    ensureDepsLinked(card.projectDir, dir); // worktree viejo sin enlazar ni excluir: lo deja listo
    const fingerprint = this.d.fingerprint(dir); // el estado que se va a probar (tras enlazar)
    const head = this.d.head?.(dir); // el commit que se va a probar
    const dirty = this.d.dirty?.(dir); // y si había más código sin confirmar
    const live = (steps: GateStep[]) => this.d.board.setGateRun(card.id, { status: "running", stage, only, steps, startedAt });
    const result = await runGates(harness, dir, this.d.spawn, live, this.now, cardEnv(card));
    const status = result.passed ? "passed" : "failed";
    const saved = this.d.board.setGateRun(card.id, { status, stage, only, steps: result.steps, fingerprint, head, dirty, startedAt, finishedAt: this.now() });
    if (result.passed) {
      this.evidence.attachPassed(card.id, result.logs, startedAt);
      if (stage === "review" && !only) this.enterReview(card.id, actor);
      return;
    }
    const failed = result.steps.find((s) => s.status === "failed")!;
    this.evidence.attachFailure(card.id, failed, startedAt);
    const stop = stage === "turn" && (saved.gateFailures ?? 0) >= MAX_TURN_FAILURES;
    const what = stage === "turn" ? `Gate "${failed.name}" failed after the last turn.` : `Gate "${failed.name}" failed. The card stays in progress.`;
    const pause = stop ? ` ${MAX_TURN_FAILURES} failures in a row: turn checks pause until the gates pass on a review request.` : "";
    this.d.board.comment(card.id, what + pause, HUB);
    if (card.ownerSessionId) this.d.tellOwner(card.ownerSessionId, failurePrompt(card, failed, stage), "gate");
  }

  private enterReview(cardId: string, actor: Actor): void {
    try {
      this.d.board.move(cardId, "review", actor);
    } catch (err) {
      // P. ej. el código cambió mientras corrían: se queda en curso y se dice por qué.
      this.d.board.comment(cardId, `Gates passed, but the card couldn't move to review: ${(err as Error).message}`, HUB);
    }
  }

  /**
   * El harness del checkout del proyecto, nunca el del worktree del worker: quien está sujeto a los gates
   * no puede debilitarlos editando su copia de .potion/harness.json.
   */
  private harnessFor(card: Card): Harness | null {
    return this.d.harness.load(card.projectDir);
  }
}

/**
 * Lo que un gate sabe de la tarjeta: su feature map, para que `invariants` exija ese y no cualquiera
 * (scripts/invariants.ts, checkFeatureMap).
 */
export function cardEnv(card: Card): Record<string, string> | undefined {
  return card.feature ? { POTION_CARD_FEATURE: card.feature } : undefined;
}

/** Lo que recibe el worker cuando un gate falla: qué tarjeta, qué gate y el final de la salida. */
export function failurePrompt(card: Card, step: GateStep, stage: GateStage = "review"): string {
  const head =
    stage === "turn"
      ? `The gate "${step.name}" failed after your last turn on card ${card.id} «${card.title}».`
      : `The gate "${step.name}" failed when card ${card.id} «${card.title}» asked for review. The card stays in progress.`;
  const next = stage === "turn" ? "Fix it; it runs again when your turn ends." : "Fix it and move the card to review again (that reruns the gates).";
  return [head, `${next} End of its output:`, "```\n" + (step.output ?? "(no output)") + "\n```"].join("\n\n");
}
