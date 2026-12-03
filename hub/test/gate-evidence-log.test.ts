import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { formatPassedLog, GateEvidenceLog, MAX_PASSED_LOGS } from "../src/gates/gate-evidence-log.ts";

type Ev = { id: string; path: string; kind: string };

/** Un tablero mínimo: guarda la evidencia de una tarjeta en memoria. */
function fakeBoard() {
  let evidence: Ev[] = [];
  let n = 0;
  const board = {
    attachEvidence: (_id: string, e: { path: string; kind: string }) => {
      evidence.push({ id: `e${++n}`, ...e });
      return { evidence } as never;
    },
    removeEvidence: (_id: string, ids: string[]) => {
      evidence = evidence.filter((e) => !ids.includes(e.id));
      return { evidence } as never;
    },
  };
  return { board, evidence: () => evidence };
}

describe("GateEvidenceLog", () => {
  test("la salida de un gate fallido va a un archivo con nombre seguro", () => {
    const dir = mkdtempSync(join(tmpdir(), "potion-evidence-"));
    const { board, evidence } = fakeBoard();
    new GateEvidenceLog(board, dir).attachFailure("c1", { name: "hub tests/unit", status: "failed", output: "boom" }, 42);
    const [e] = evidence();
    expect(e!.path).toBe(join(dir, "c1", "gate-hub_tests_unit-42.log"));
    expect(readFileSync(e!.path, "utf8")).toBe("boom");
  });

  test(`conserva solo las últimas ${MAX_PASSED_LOGS} pasadas verdes y borra los archivos viejos`, () => {
    const dir = mkdtempSync(join(tmpdir(), "potion-evidence-"));
    const { board, evidence } = fakeBoard();
    const log = new GateEvidenceLog(board, dir);
    const entry = { name: "t", command: "true", exitCode: 0, durationMs: 1, output: "" };
    for (let i = 0; i <= MAX_PASSED_LOGS; i++) log.attachPassed("c1", [entry], 100);
    const paths = evidence().map((e) => e.path);
    expect(paths).toHaveLength(MAX_PASSED_LOGS);
    expect(existsSync(join(dir, "c1", "gates-passed-100.log"))).toBe(false);
    expect(paths[0]).toEqual(join(dir, "c1", "gates-passed-100-2.log"));
  });

  test("formatPassedLog: una sección por gate", () => {
    const text = formatPassedLog([{ name: "lint", command: "bun lint", exitCode: 0, durationMs: 5, output: "ok\n" }]);
    expect(text).toBe("=== lint ===\ncommand: bun lint\nexitCode: 0\ndurationMs: 5\n\nok\n");
  });
});
