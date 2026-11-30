import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ArenaService } from "../src/board/arena-service.ts";
import { BoardService } from "../src/board/board-service.ts";
import { parseReview } from "../src/board/card-review.ts";
import { canMove, type RuleResult } from "../src/board/card-rules.ts";
import { createHubBus } from "../src/hub-events.ts";
import type { Actor, Card, CardStatus, Evidence, GateRun, SessionEvent } from "../src/protocol/index.ts";
import { CardRepository } from "../src/store/card-repository.ts";
import { openDatabase } from "../src/store/database.ts";
import { FUZZ_RUNS, fuzz, type Rng } from "./fakes/fuzz.ts";

// Fuzz de los guardrails de 0044: datos al azar, y se comprueba lo que nunca debe pasar.

const STATUSES: CardStatus[] = ["backlog", "ready", "in_progress", "review", "verified", "done", "blocked"];
const KINDS: Evidence["kind"][] = ["test", "screenshot", "video", "log", "trace", "other"];
const HUMAN: Actor = { kind: "human" };
const session = (id: string): Actor => ({ kind: "session", sessionId: id, personaId: `p-${id}` });
const actorOf = (r: Rng): Actor => (r.bool(0.3) ? HUMAN : session(r.pick(["s-owner", "s-a", "s-b"])));
const GATES: (RuleResult | undefined)[] = [
  undefined,
  { ok: true },
  { ok: false, code: "needs_gates", reason: "gates" },
  { ok: false, code: "needs_human", reason: "no harness" },
];

function randomCard(r: Rng): Card {
  const evidence: Evidence[] = Array.from({ length: r.int(4) }, (_, i) => ({ id: `e${i}`, path: `/p/e${i}`, kind: r.pick(KINDS), addedBy: actorOf(r), addedAt: 1 }));
  const ids = [...evidence.map((e) => e.id), "ghost"];
  const verdicts = Array.from({ length: r.int(3) }, (_, i) => ({
    id: `v${i}`,
    verdict: r.pick(["PASS", "FAIL", "BLOCKED"] as const),
    reason: r.text(10),
    evidenceIds: r.subset(ids),
    by: actorOf(r),
    createdAt: 2 + i,
  }));
  return {
    id: "c",
    projectDir: "/p",
    title: r.text(8),
    body: r.text(20),
    status: r.pick(STATUSES),
    ownerSessionId: r.bool(0.8) ? "s-owner" : undefined,
    feature: r.bool(0.5) ? r.pick(["login", "gates"]) : undefined,
    assignees: [],
    evidence,
    verdicts,
    comments: [],
    createdAt: 1,
    updatedAt: 1,
  };
}

describe("fuzz: card-rules", () => {
  test("ningún movimiento a verified/done rompe las reglas, con cualquier tarjeta, actor y resultado de gates", async () => {
    await fuzz(FUZZ_RUNS * 5, (r) => {
      const card = randomCard(r);
      const to = r.pick(STATUSES);
      const actor = actorOf(r);
      const g = r.pick(GATES);
      const res = canMove(card, to, actor, r.bool() ? r.text(5) : undefined, g && (() => g));
      expect(typeof res.ok).toBe("boolean");
      if (!res.ok) expect(res.reason.length).toBeGreaterThan(0);
      if (!res.ok || to === card.status) return;
      if (to === "verified") {
        const last = card.verdicts.at(-1)!;
        expect(last.verdict).toBe("PASS");
        expect(last.by.kind === "session" && last.by.sessionId === card.ownerSessionId).toBe(false);
        const cited = card.evidence.filter((e) => last.evidenceIds.includes(e.id));
        expect(last.evidenceIds.length).toBeGreaterThan(0);
        if (card.feature && last.by.kind !== "human") expect(cited.some((e) => e.kind === "screenshot" || e.kind === "video")).toBe(true);
        if (g && !g.ok && g.code === "needs_gates") throw new Error("verified con gates en rojo");
        if (g && !g.ok && g.code === "needs_human") expect(actor.kind).toBe("human");
      }
      if (to === "review" && g && !g.ok) expect(g.code).toBe("needs_human");
      if (to === "done") expect(actor.kind).toBe("human");
    });
  });
});

describe("fuzz: veredictos en un tablero real", () => {
  test("un PASS solo verifica si cumple todo; si se queda en review, queda dicho por qué", async () => {
    const dir = mkdtempSync(join(tmpdir(), "potion-fuzz-"));
    for (const k of KINDS) writeFileSync(join(dir, `${k}.bin`), k);
    let gate: RuleResult = { ok: true };
    const board = new BoardService({
      cards: new CardRepository(openDatabase(":memory:")),
      sessions: { exists: () => true },
      personas: { exists: () => true },
      evidenceRoots: [dir],
      bus: createHubBus(),
      gates: { check: () => gate },
    });
    await fuzz(FUZZ_RUNS, (r) => {
      gate = { ok: true };
      const c = board.create({ projectDir: dir, title: r.text(8).trim() || "t", body: r.text(20), feature: r.bool() ? "login" : undefined });
      board.assign(c.id, { ownerSessionId: "s-owner" });
      for (const to of ["ready", "in_progress", "review"] as const) board.move(c.id, to, HUMAN);
      for (const k of r.subset(KINDS)) board.attachEvidence(c.id, { path: join(dir, `${k}.bin`), kind: k }, session("s-owner"));
      gate = r.pick(GATES.filter((x): x is RuleResult => !!x));
      const before = board.get(c.id);
      const by = actorOf(r);
      const evidenceIds = r.subset(before.evidence.map((e) => e.id));
      const after = board.submitVerdict(c.id, { verdict: r.pick(["PASS", "FAIL", "BLOCKED"] as const), reason: r.text(10) || "x", evidenceIds }, by);
      const v = after.verdicts.at(-1)!;
      if (after.status === "verified") {
        expect(v.verdict).toBe("PASS");
        expect(by.kind === "session" && by.sessionId === "s-owner").toBe(false);
        expect(evidenceIds.length).toBeGreaterThan(0);
        if (gate.ok === false) expect(gate.code === "needs_human" && by.kind === "human").toBe(true);
        const cited = after.evidence.filter((e) => evidenceIds.includes(e.id));
        if (after.feature && by.kind !== "human") expect(cited.some((e) => e.kind === "screenshot" || e.kind === "video")).toBe(true);
      }
      if (v.verdict === "PASS" && after.status === "review") {
        expect(after.comments.length).toBe(before.comments.length + 1);
        expect(after.comments.at(-1)!.text).toStartWith("PASS recorded, but the card stays in review: ");
      } else {
        expect(after.comments.length).toBe(before.comments.length);
      }
      if (v.verdict === "FAIL") expect(after.status).toBe("in_progress");
      if (v.verdict === "BLOCKED") expect(after.status).toBe("blocked");
    });
  }, 120_000);
});

describe("fuzz: parseReview", () => {
  test("con texto basura o JSON a medias nunca lanza y solo deja evidencia de la tarjeta", async () => {
    await fuzz(FUZZ_RUNS * 5, (r) => {
      const card = randomCard(r);
      const known = card.evidence.map((e) => e.id);
      const json = JSON.stringify({ verdict: r.pick(["PASS", "FAIL", "BLOCKED", "pass", 1, null]), reason: r.bool() ? r.text(10) : 3, evidenceIds: r.bool() ? r.subset([...known, "x", "y"]) : r.text(5) });
      const cut = r.bool(0.3) ? json.slice(0, r.int(json.length)) : json;
      const text = [r.text(30), cut, r.text(30)].join(r.pick(["", "\n", "```"]));
      const a = parseReview(text, card);
      if (!a) return;
      expect(["PASS", "FAIL", "BLOCKED"]).toContain(a.verdict);
      expect(a.reason.length).toBeGreaterThan(0);
      for (const id of a.evidenceIds) expect(known).toContain(id);
    });
  });
});

describe("fuzz: arena", () => {
  test("el juez solo ve intentos en verde y el ganador siempre es uno de ellos", async () => {
    await fuzz(FUZZ_RUNS / 10, async (r) => {
      const n = 2 + r.int(2);
      const statuses = Array.from({ length: n }, () => r.pick(["passed", "failed", "none"] as const));
      const bus = createHubBus();
      const board = new BoardService({ cards: new CardRepository(openDatabase(":memory:")), sessions: { exists: () => true }, personas: { exists: () => true }, evidenceRoots: [], bus });
      const prompts: string[] = [];
      let k = 0;
      const arena = new ArenaService({
        board,
        sessions: { start: (i) => ({ id: `s-${i.personaId}`, personaId: i.personaId }) as never, stop: () => {} },
        worktrees: { create: (_r, id) => ({ dir: `/wt/${id}`, branch: `potion/${id}` }), remove: () => {} },
        gates: async (dir) => {
          const s = statuses[Number(dir.slice(-1)) - 1]!;
          return s === "none" ? undefined : ({ status: s, stage: "review", steps: [], startedAt: 1 } as GateRun);
        },
        git: { changes: () => ({ projectDir: "", isGit: true, branch: null, worktree: false, files: [] }), diff: () => "" },
        ask: async (_j, prompt) => {
          prompts.push(prompt);
          const labels = ["A", "B", "C"].filter((l) => prompt.includes(`## Respuesta ${l}`));
          if (r.bool(0.1)) return r.text(20); // juez que no cumple el formato
          const scores = Object.fromEntries(labels.map((l) => [l, { score: r.int(11), reason: r.text(5) || "x" }]));
          return JSON.stringify({ ...scores, winner: r.pick([...labels, "tie"]) });
        },
        defaultJudge: () => "rex",
        bus,
        newId: () => `a${++k}`,
        random: r.next,
      });
      arena.start();
      const card = board.create({ projectDir: "/repo", title: "t", body: "" });
      const people = ["nova", "kai", "ada"].slice(0, n);
      arena.open(card.id, people, undefined, HUMAN);
      for (const p of people) {
        bus.emit("session.event", { seq: null, ts: 0, sessionId: `s-${p}`, event: { kind: "turn_end", outcome: "success" } as SessionEvent });
        await Bun.sleep(1);
      }
      const green = statuses.map((s, i) => (s === "failed" ? null : `a${i + 1}`)).filter(Boolean);
      const decided = board.get(card.id).arena!;
      expect(decided.status).toBe("decided");
      expect(prompts.length).toBe(green.length >= 2 ? 1 : 0);
      for (const p of prompts) expect(p).not.toContain("## Gates: failed");
      if (decided.winnerId) expect(green).toContain(decided.winnerId);
      if (green.length === 1) expect(decided.winnerId).toBe(green[0]!);
      if (green.length < 2) expect(decided.error).toBeUndefined();
      if (green.length === 0) expect(decided.winnerId).toBeUndefined();
      for (const a of decided.attempts) if (a.gateRun?.status === "failed") expect(a.score).toBeUndefined();
    });
  }, 120_000);
});
