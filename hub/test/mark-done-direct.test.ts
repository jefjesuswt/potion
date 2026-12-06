import { describe, expect, test } from "bun:test";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BoardService } from "../src/board/board-service.ts";
import { canMove, canDirectDone } from "../src/board/card-rules.ts";
import { createHubBus } from "../src/hub-events.ts";
import { CardRepository } from "../src/store/card-repository.ts";
import { openDatabase } from "../src/store/database.ts";
import type { Actor, Card } from "../src/protocol/index.ts";

const HUMAN: Actor = { kind: "human" };
const OWNER: Actor = { kind: "session", sessionId: "s-owner", personaId: "kai" };
const OTHER: Actor = { kind: "session", sessionId: "s-rev", personaId: "rex" };

const card = (over: Partial<Card> = {}): Card => ({
  id: "c1",
  projectDir: "/p",
  title: "t",
  body: "",
  status: "review",
  ownerSessionId: "s-owner",
  assignees: [],
  evidence: [{ id: "e1", path: "/p/gates.log", kind: "log" as const, addedBy: OTHER, addedAt: 1 }],
  verdicts: [],
  comments: [],
  createdAt: 1,
  updatedAt: 1,
  ...over,
});
const pass = (by: Actor, evidenceIds = ["e1"]) => ({ id: "v", verdict: "PASS" as const, reason: "ok", evidenceIds, by, createdAt: 2 });

describe("review → done directo (26180b7d)", () => {
  test("humano + PASS de agente distinto con evidencia → done sin captura ni huella", () => {
    // Con feature map y solo log: verified exigiría captura, el done directo no.
    const c = card({ feature: "pipeline", verdicts: [pass(OTHER)] });
    expect(canDirectDone(c, HUMAN).ok).toBe(true);
    expect(canMove(c, "done", HUMAN, undefined, () => ({ ok: false as const, code: "needs_gates" as const, reason: "stale" })).ok).toBe(true);
    expect(canMove(c, "verified", HUMAN).ok).toBe(false); // ese sí pide captura
  });

  test("agente → rechazado; sin PASS / FAIL / PASS del owner → rechazado", () => {
    const c = card({ verdicts: [pass(OTHER)] });
    expect(canMove(c, "done", OTHER)).toMatchObject({ ok: false, code: "needs_human" });
    expect(canMove(card(), "done", HUMAN)).toMatchObject({ ok: false, code: "needs_pass" });
    expect(canMove(card({ verdicts: [{ ...pass(OTHER), verdict: "FAIL" }] }), "done", HUMAN)).toMatchObject({ ok: false, code: "needs_pass" });
    expect(canMove(card({ verdicts: [pass(OWNER)] }), "done", HUMAN)).toMatchObject({ ok: false, code: "needs_pass" });
    expect(canMove(card({ verdicts: [pass(OTHER, [])] }), "done", HUMAN)).toMatchObject({ ok: false, code: "needs_pass" });
  });

  test("move registra el PASS humano «Confirmed done»", () => {
    const dir = mkdtempSync(join(tmpdir(), "potion-done-direct-"));
    const b = new BoardService({
      cards: new CardRepository(openDatabase(":memory:")),
      sessions: { exists: () => true },
      personas: { exists: () => true },
      evidenceRoots: [dir],
      bus: createHubBus(),
    });
    let c = b.create({ projectDir: dir, title: "t", body: "", feature: "pipeline" });
    b.assign(c.id, { ownerSessionId: "s-owner" });
    for (const to of ["ready", "in_progress", "review"] as const) c = b.move(c.id, to, HUMAN);
    writeFileSync(join(dir, "gates.log"), "ok");
    c = b.attachEvidence(c.id, { path: "gates.log", kind: "log" }, OTHER);
    const evId = c.evidence[0]!.id;
    // El PASS del agente no verifica (feature sin captura): se queda en review con aviso.
    c = b.submitVerdict(c.id, { verdict: "PASS", reason: "pasa", evidenceIds: [evId] }, OTHER);
    expect(c.status).toBe("review");
    // El agente no puede cerrarla; el humano sí, y queda su PASS.
    expect(() => b.move(c.id, "done", OTHER)).toThrow();
    const done = b.move(c.id, "done", HUMAN);
    expect(done.status).toBe("done");
    expect(done.verdicts.at(-1)).toMatchObject({ verdict: "PASS", reason: "Confirmed done", by: HUMAN });
    expect(done.verdicts.at(-1)!.evidenceIds).toEqual([evId]);
  });
});
