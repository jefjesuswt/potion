import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BoardService } from "../src/board/board-service.ts";
import { canMove } from "../src/board/card-rules.ts";
import { GateService } from "../src/gates/gate-service.ts";
import type { Harness } from "../src/gates/harness.ts";
import { createHubBus } from "../src/hub-events.ts";
import { CardRepository } from "../src/store/card-repository.ts";
import { openDatabase } from "../src/store/database.ts";
import type { Spawn, SpawnResult } from "../src/gates/gate-runner.ts";

const HUMAN = { kind: "human" } as const;
const REVIEWER = { kind: "session", sessionId: "s-rev", personaId: "rev" } as const;
const OWNER = "s-owner";

const H: Harness = {
  gates: [
    { name: "typecheck", run: "echo typecheck", timeoutSec: 60, on: ["turn", "review"] },
    { name: "e2e", run: "echo e2e", timeoutSec: 60, on: ["review"] },
  ],
};

function setup() {
  const home = mkdtempSync(join(tmpdir(), "potion-human-pass-"));
  const bus = createHubBus();
  let fingerprint = "f1";
  const answers: Record<string, SpawnResult> = {};
  const spawn: Spawn = async (cmd) => {
    const name = cmd.at(-1)!.replace(/^echo /, "");
    return answers[name] ?? { exitCode: 0, output: "" };
  };
  let gates!: GateService;
  const board = new BoardService({
    cards: new CardRepository(openDatabase(":memory:")),
    sessions: { exists: () => true },
    personas: { exists: () => true },
    evidenceRoots: [home],
    bus,
    gates: { check: (c, a, to) => (gates as GateService).check(c, a, to) },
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
  return {
    board,
    gates,
    card,
    setFingerprint: (f: string) => (fingerprint = f),
    writeEv: (cId: string) => {
      const p = join(home, `ev-${Math.random().toString(36).slice(2)}.png`);
      writeFileSync(p, "x");
      return board.attachEvidence(cId, { path: p, kind: "log" }, HUMAN).evidence.at(-1)!;
    },
  };
}

describe("PASS humano con huella cambiada", () => {
  test("humano → verified; sesión → review", async () => {
    const s = setup();
    await s.gates.requestReview(s.card.id, HUMAN).done;
    const ev = s.writeEv(s.card.id);
    s.setFingerprint("cambiado");

    const human = s.board.submitVerdict(
      s.card.id,
      { verdict: "PASS", reason: "ok", evidenceIds: [ev.id] },
      HUMAN,
    );
    expect(human.status).toBe("verified");

    // Sesión con la misma huella cambiada se queda en review.
    const s2 = setup();
    await s2.gates.requestReview(s2.card.id, HUMAN).done;
    const ev2 = s2.writeEv(s2.card.id);
    s2.setFingerprint("cambiado");
    const sess = s2.board.submitVerdict(
      s2.card.id,
      { verdict: "PASS", reason: "ok", evidenceIds: [ev2.id] },
      REVIEWER,
    );
    expect(sess.status).toBe("review");
  });

  test("move humano a verified con huella cambiada vale si hubo un verde alguna vez", async () => {
    const s = setup();
    await s.gates.requestReview(s.card.id, HUMAN).done;
    const ev = s.writeEv(s.card.id);
    const fresh = s.board.get(s.card.id);
    // Simula el estado viejo: PASS humano registrado pero retenido en review por la huella.
    const held = {
      ...fresh,
      status: "review" as const,
      verdicts: [{ id: "v1", verdict: "PASS" as const, reason: "ok", evidenceIds: [ev.id], by: HUMAN, createdAt: 2 }],
    };
    s.setFingerprint("tras-merge");
    expect(canMove(held, "verified", HUMAN, undefined, () => s.gates.check(held, HUMAN, "verified")).ok).toBe(true);
    expect(canMove(held, "verified", REVIEWER, undefined, () => s.gates.check(held, REVIEWER, "verified")).ok).toBe(false);
  });

  test("sin verde nunca, el humano tampoco verifica", async () => {
    const s = setup();
    await s.gates.requestReview(s.card.id, HUMAN).done;
    // Card en review con verde viejo, luego lo borramos para simular "nunca pasó".
    const withGreen = s.board.get(s.card.id);
    const noRun = { ...withGreen, gateRun: undefined };
    const ev = s.writeEv(s.card.id);
    const withPass = {
      ...noRun,
      verdicts: [{ id: "v1", verdict: "PASS" as const, reason: "ok", evidenceIds: [ev.id], by: HUMAN, createdAt: 2 }],
    };
    expect(canMove(withPass, "verified", HUMAN, undefined, () => s.gates.check(withPass, HUMAN, "verified")).ok).toBe(false);
    // Y un verde fallido tampoco vale.
    const failed = { ...withGreen, gateRun: { ...withGreen.gateRun!, status: "failed" as const } };
    const withFailPass = {
      ...failed,
      verdicts: [{ id: "v1", verdict: "PASS" as const, reason: "ok", evidenceIds: [ev.id], by: HUMAN, createdAt: 2 }],
    };
    expect(canMove(withFailPass, "verified", HUMAN, undefined, () => s.gates.check(withFailPass, HUMAN, "verified")).ok).toBe(false);
  });
});
