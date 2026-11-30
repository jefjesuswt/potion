import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import type { Actor, Card, GateRun, GateStage, GateStep } from "../protocol/index.ts";
import type { BoardService } from "../board/board-service.ts";
import { BoardError } from "../board/board-service.ts";
import { canMove, gatesPassed, type RuleResult } from "../board/card-rules.ts";
import { runGates, type GateLogEntry, type Spawn } from "./gate-runner.ts";
import type { Harness } from "./harness.ts";

export type GateServiceDeps = {
  board: Pick<BoardService, "get" | "list" | "move" | "setGateRun" | "comment" | "attachEvidence" | "removeEvidence">;
  /** Carpeta donde trabajó el owner de la tarjeta (su worktree), o la del proyecto si no tiene. */
  workDir(card: Card): string;
  harness: { load(dir: string): Harness | null };
  spawn: Spawn;
  fingerprint(dir: string): string | undefined;
  /** Devuelve el fallo al worker en su siguiente turno. */
  tellOwner(sessionId: string, text: string): void;
  /** Dónde se guardan los logs de gates (fallos y pasadas verdes) como evidencia de la tarjeta (dentro de ~/.potion). */
  evidenceDir: string;
  now?: () => number;
};

const HUB: Actor = { kind: "human" };

/** Fallos seguidos tras los que los gates de fin de turno dejan de correr solos: el worker no avanza. */
export const MAX_TURN_FAILURES = 3;

/** Máximo de pasadas verdes que se conservan como evidencia por tarjeta; las anteriores se borran. */
export const MAX_PASSED_LOGS = 3;

const PASSED_LOG_PREFIX = "gates-passed-";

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

  constructor(private readonly d: GateServiceDeps) {
    this.now = d.now ?? Date.now;
  }

  /** La regla de "→ review" y "→ verified" para BoardService. Sin harness, `needs_human` (ver gateWaived). */
  check(card: Card): RuleResult {
    const dir = this.d.workDir(card);
    if (!this.harnessFor(card)) return { ok: false, code: "needs_human", reason: NO_HARNESS };
    return gatesPassed(card, this.d.fingerprint(dir));
  }

  /**
   * Mover a review pasa por aquí. Si ya pasó para este estado (o no hay harness), mueve; si no, lanza
   * los gates y devuelve la tarjeta con `gateRun` en marcha. `done` se resuelve al acabar (para tests).
   */
  requestReview(cardId: string, actor: Actor): { card: Card; done: Promise<void> } {
    const card = this.d.board.get(cardId);
    const harness = this.harnessFor(card);
    if (!harness || this.check(card).ok) return { card: this.d.board.move(cardId, "review", actor), done: Promise.resolve() };
    const flow = canMove(card, "review", actor); // primero, que el salto sea válido (p. ej. no desde backlog)
    if (!flow.ok) throw new BoardError(flow.code, flow.reason);
    if (this.running.has(cardId)) return { card, done: Promise.resolve() };
    const dir = this.d.workDir(card);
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
    return { status: r.passed ? "passed" : "failed", stage: "review", steps: r.steps, fingerprint: this.d.fingerprint(dir), startedAt, finishedAt: this.now() };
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
    const fingerprint = this.d.fingerprint(dir); // el estado que se va a probar
    const live = (steps: GateStep[]) => this.d.board.setGateRun(card.id, { status: "running", stage, only, steps, startedAt });
    const result = await runGates(harness, dir, this.d.spawn, live, this.now, cardEnv(card));
    const status = result.passed ? "passed" : "failed";
    const saved = this.d.board.setGateRun(card.id, { status, stage, only, steps: result.steps, fingerprint, startedAt, finishedAt: this.now() });
    if (result.passed) {
      this.attachPassedLog(card.id, result.logs, startedAt);
      if (stage === "review" && !only) this.enterReview(card.id, actor);
      return;
    }
    const failed = result.steps.find((s) => s.status === "failed")!;
    this.attachLog(card.id, failed, startedAt);
    const stop = stage === "turn" && (saved.gateFailures ?? 0) >= MAX_TURN_FAILURES;
    const what = stage === "turn" ? `Gate "${failed.name}" failed after the last turn.` : `Gate "${failed.name}" failed. The card stays in progress.`;
    const pause = stop ? ` ${MAX_TURN_FAILURES} failures in a row: turn checks pause until the gates pass on a review request.` : "";
    this.d.board.comment(card.id, what + pause, HUB);
    if (card.ownerSessionId) this.d.tellOwner(card.ownerSessionId, failurePrompt(card, failed, stage));
  }

  private enterReview(cardId: string, actor: Actor): void {
    try {
      this.d.board.move(cardId, "review", actor);
    } catch (err) {
      // P. ej. el código cambió mientras corrían: se queda en curso y se dice por qué.
      this.d.board.comment(cardId, `Gates passed, but the card couldn't move to review: ${(err as Error).message}`, HUB);
    }
  }

  /** La salida del gate que falló, como evidencia "log": sobrevive a la siguiente pasada y la ve el revisor. */
  private attachLog(cardId: string, step: GateStep, startedAt: number): void {
    try {
      const dir = resolve(this.d.evidenceDir, cardId);
      mkdirSync(dir, { recursive: true });
      const path = join(dir, `gate-${step.name.replace(/[^\w.-]+/g, "_")}-${startedAt}.log`);
      writeFileSync(path, step.output ?? "(no output)");
      this.d.board.attachEvidence(cardId, { path, kind: "log" }, HUB);
    } catch (err) {
      console.error(`[gates] no se pudo guardar la salida de "${step.name}":`, (err as Error).message);
    }
  }

  /**
   * Un único log por pasada verde con todos los gates (nombre, comando, exitCode, duración y final de salida).
   * Conserva como mucho las últimas [MAX_PASSED_LOGS] pasadas verdes de la tarjeta y borra las anteriores.
   */
  private attachPassedLog(cardId: string, logs: GateLogEntry[], startedAt: number): void {
    try {
      const dir = resolve(this.d.evidenceDir, cardId);
      mkdirSync(dir, { recursive: true });
      let path = join(dir, `${PASSED_LOG_PREFIX}${startedAt}.log`);
      for (let n = 2; existsSync(path); n++) path = join(dir, `${PASSED_LOG_PREFIX}${startedAt}-${n}.log`);
      writeFileSync(path, formatPassedLog(logs));
      const updated = this.d.board.attachEvidence(cardId, { path, kind: "log" }, HUB);
      const passed = updated.evidence.filter((e) => {
        if (e.kind !== "log") return false;
        const name = basename(e.path);
        return resolve(dirname(e.path)) === dir && name.startsWith(PASSED_LOG_PREFIX) && name.endsWith(".log");
      });
      if (passed.length > MAX_PASSED_LOGS) {
        const stale = passed.slice(0, passed.length - MAX_PASSED_LOGS);
        const after = this.d.board.removeEvidence(cardId, stale.map((e) => e.id));
        const keptPaths = new Set(after.evidence.map((e) => e.path));
        for (const e of stale) {
          if (!keptPaths.has(e.path)) rmSync(e.path, { force: true });
        }
      }
    } catch (err) {
      console.error(`[gates] no se pudo guardar el log de la pasada verde:`, (err as Error).message);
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

/** Formato de un log de pasada verde: una sección por gate con su comando, exitCode, duración y salida. */
export function formatPassedLog(entries: GateLogEntry[]): string {
  return (
    entries
      .map((e) => {
        const body = e.output.trimEnd() || "(no output)";
        return [`=== ${e.name} ===`, `command: ${e.command}`, `exitCode: ${e.exitCode}`, `durationMs: ${e.durationMs}`, "", body].join("\n");
      })
      .join("\n\n") + "\n"
  );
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
