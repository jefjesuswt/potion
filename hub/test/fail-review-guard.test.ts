import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BoardService } from "../src/board/board-service.ts";
import { rejectionPrompt } from "../src/board/verdict-feedback.ts";
import { failurePrompt, GateService } from "../src/gates/gate-service.ts";
import type { Spawn } from "../src/gates/gate-runner.ts";
import type { Harness } from "../src/gates/harness.ts";
import { createHubBus } from "../src/hub-events.ts";
import { CardRepository } from "../src/store/card-repository.ts";
import { openDatabase } from "../src/store/database.ts";

const HUMAN = { kind: "human" } as const;
const REVIEWER = { kind: "session", sessionId: "s-rev", personaId: "rev" } as const;
const OWNER = "s-owner";

const H: Harness = {
  gates: [{ name: "typecheck", run: "echo typecheck", timeoutSec: 60, on: ["review"] }],
};

function setup() {
  const home = mkdtempSync(join(tmpdir(), "potion-failguard-"));
  const bus = createHubBus();
  let fingerprint = "f1";
  const calls: string[] = [];
  const spawn: Spawn = async (cmd) => {
    calls.push(cmd.at(-1)!);
    return { exitCode: 0, output: "" };
  };
  let gates!: GateService;
  const board = new BoardService({
    cards: new CardRepository(openDatabase(":memory:")),
    sessions: { exists: () => true },
    personas: { exists: () => true },
    evidenceRoots: [home],
    bus,
    gates: { check: (c, a, t) => (gates as GateService).check(c, a, t) },
    fingerprint: () => fingerprint,
  });
  gates = new GateService({
    board,
    workDir: (c) => c.projectDir,
    harness: { load: () => H },
    spawn,
    fingerprint: () => fingerprint,
    tellOwner: () => {},
    evidenceDir: join(home, "evidence"),
  });
  const card = board.create({ projectDir: home, title: "t", body: "" });
  board.assign(card.id, { ownerSessionId: OWNER });
  board.move(card.id, "ready", HUMAN);
  board.move(card.id, "in_progress", HUMAN);
  return { board, gates, card, calls, home, setFingerprint: (f: string) => (fingerprint = f) };
}

describe("FAIL sin cambios no vuelve a review", () => {
  test("FAIL seguido de move a review sin cambios → rechazo; con commit nuevo → acepta", async () => {
    const s = setup();
    await s.gates.requestReview(s.card.id, HUMAN).done;
    expect(s.board.get(s.card.id).status).toBe("review");

    s.board.submitVerdict(s.card.id, { verdict: "FAIL", reason: "el menú queda cortado", evidenceIds: [] }, REVIEWER);
    expect(s.board.get(s.card.id).status).toBe("in_progress");
    expect(s.board.get(s.card.id).verdicts.at(-1)).toMatchObject({ verdict: "FAIL", fingerprint: "f1" });

    const callsAfterFail = s.calls.length;
    expect(() => s.gates.requestReview(s.card.id, HUMAN)).toThrow(/Hay un FAIL de rev sin atender/);
    expect(s.board.get(s.card.id).status).toBe("in_progress");
    expect(s.calls).toHaveLength(callsAfterFail);

    s.setFingerprint("f2");
    await s.gates.requestReview(s.card.id, HUMAN).done;
    expect(s.board.get(s.card.id).status).toBe("review");
  });

  test("el aviso al worker se distingue de un fallo de gate", () => {
    const s = setup();
    const path = join(s.home, "ev.png");
    writeFileSync(path, "x");
    const ev = s.board.attachEvidence(s.card.id, { path, kind: "screenshot" }, HUMAN).evidence.at(-1)!;
    s.board.submitVerdict(s.card.id, { verdict: "FAIL", reason: "el menú queda cortado", evidenceIds: [ev.id] }, REVIEWER);
    const card = s.board.get(s.card.id);
    const prompt = rejectionPrompt(card, card.verdicts.at(-1)!);
    expect(prompt.startsWith("FAIL de revisión (rev)")).toBe(true);
    expect(prompt).toContain("el menú queda cortado");
    expect(prompt).toContain(path);
    const gatePrompt = failurePrompt(card, { name: "typecheck", status: "failed", output: "boom" });
    expect(gatePrompt).not.toContain("FAIL de revisión");
  });
});
