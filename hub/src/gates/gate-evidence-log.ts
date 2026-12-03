import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import type { Actor, GateStep } from "../protocol/index.ts";
import type { BoardService } from "../board/board-service.ts";
import type { GateLogEntry } from "./gate-runner.ts";

/** Máximo de pasadas verdes que se conservan como evidencia por tarjeta; las anteriores se borran. */
export const MAX_PASSED_LOGS = 3;

const PASSED_LOG_PREFIX = "gates-passed-";
const HUB: Actor = { kind: "human" };

/**
 * Los logs de gates como evidencia de la tarjeta, en `<evidenceDir>/<cardId>/`: la salida del gate que
 * falló y un log por pasada verde (solo las últimas [MAX_PASSED_LOGS]). Si no se puede escribir, se avisa
 * por consola y los gates siguen.
 */
export class GateEvidenceLog {
  constructor(
    private readonly board: Pick<BoardService, "attachEvidence" | "removeEvidence">,
    private readonly evidenceDir: string,
  ) {}

  /** La salida del gate que falló, como evidencia "log": sobrevive a la siguiente pasada y la ve el revisor. */
  attachFailure(cardId: string, step: GateStep, startedAt: number): void {
    try {
      const dir = this.cardDir(cardId);
      const path = join(dir, `gate-${step.name.replace(/[^\w.-]+/g, "_")}-${startedAt}.log`);
      writeFileSync(path, step.output ?? "(no output)");
      this.board.attachEvidence(cardId, { path, kind: "log" }, HUB);
    } catch (err) {
      console.error(`[gates] no se pudo guardar la salida de "${step.name}":`, (err as Error).message);
    }
  }

  /**
   * Un único log por pasada verde con todos los gates (nombre, comando, exitCode, duración y final de salida).
   * Conserva como mucho las últimas [MAX_PASSED_LOGS] pasadas verdes de la tarjeta y borra las anteriores.
   */
  attachPassed(cardId: string, logs: GateLogEntry[], startedAt: number): void {
    try {
      const dir = this.cardDir(cardId);
      let path = join(dir, `${PASSED_LOG_PREFIX}${startedAt}.log`);
      for (let n = 2; existsSync(path); n++) path = join(dir, `${PASSED_LOG_PREFIX}${startedAt}-${n}.log`);
      writeFileSync(path, formatPassedLog(logs));
      const updated = this.board.attachEvidence(cardId, { path, kind: "log" }, HUB);
      const passed = updated.evidence.filter((e) => {
        if (e.kind !== "log") return false;
        const name = basename(e.path);
        return resolve(dirname(e.path)) === dir && name.startsWith(PASSED_LOG_PREFIX) && name.endsWith(".log");
      });
      if (passed.length > MAX_PASSED_LOGS) this.prune(cardId, passed.slice(0, passed.length - MAX_PASSED_LOGS));
    } catch (err) {
      console.error(`[gates] no se pudo guardar el log de la pasada verde:`, (err as Error).message);
    }
  }

  /** Quita de la tarjeta las pasadas verdes viejas y borra su archivo si ya nadie lo referencia. */
  private prune(cardId: string, stale: { id: string; path: string }[]): void {
    const after = this.board.removeEvidence(cardId, stale.map((e) => e.id));
    const keptPaths = new Set(after.evidence.map((e) => e.path));
    for (const e of stale) {
      if (!keptPaths.has(e.path)) rmSync(e.path, { force: true });
    }
  }

  private cardDir(cardId: string): string {
    const dir = resolve(this.evidenceDir, cardId);
    mkdirSync(dir, { recursive: true });
    return dir;
  }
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
