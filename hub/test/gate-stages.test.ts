import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { BoardService, GATE_HISTORY } from "../src/board/board-service.ts";
import { reviewPrompt } from "../src/board/card-review.ts";
import { canMove } from "../src/board/card-rules.ts";
import { rejectionPrompt, verdictFeedback } from "../src/board/verdict-feedback.ts";
import { GateService, MAX_PASSED_LOGS, MAX_TURN_FAILURES } from "../src/gates/gate-service.ts";
import { OUTPUT_TAIL, type Spawn, type SpawnResult } from "../src/gates/gate-runner.ts";
import type { Harness } from "../src/gates/harness.ts";
import { createHubBus } from "../src/hub-events.ts";
import type { Card } from "../src/protocol/index.ts";
import { CardRepository } from "../src/store/card-repository.ts";
import { openDatabase } from "../src/store/database.ts";

const OWNER = "s-owner";
const HUMAN = { kind: "human" } as const;

/** Tablero real en memoria + GateService con huella y spawn controlados. */
function setup(harness: Harness | ((dir: string) => Harness | null), now?: () => number, workDir?: string, guard?: { head?: string; isClean?: boolean; dirty?: boolean }) {
  const home = mkdtempSync(join(tmpdir(), "potion-stages-"));
  const bus = createHubBus();
  let fingerprint = "f1";
  const answers: Record<string, SpawnResult> = {};
  const calls: string[] = [];
  const envs: (Record<string, string> | undefined)[] = [];
  const told: { sessionId: string; text: string }[] = [];
  const spawn: Spawn = async (cmd, _cwd, _t, env) => {
    const name = cmd.at(-1)!.replace(/^echo /, "");
    calls.push(name);
    envs.push(env);
    return answers[name] ?? { exitCode: 0, output: "" };
  };
  let gates: GateService;
  const board = new BoardService({
    cards: new CardRepository(openDatabase(":memory:")),
    sessions: { exists: () => true },
    personas: { exists: () => true },
    evidenceRoots: [home],
    bus,
    gates: { check: (c) => gates.check(c) },
  });
  gates = new GateService({
    board,
    workDir: (c) => workDir ?? c.projectDir,
    harness: { load: (dir) => (typeof harness === "function" ? harness(dir) : harness) },
    spawn,
    fingerprint: () => fingerprint,
    head: guard ? () => guard.head : undefined,
    dirty: guard ? () => guard.dirty : undefined,
    isClean: guard ? () => guard.isClean : undefined,
    tellOwner: (sessionId, text) => told.push({ sessionId, text }),
    evidenceDir: join(home, "evidence"),
    now,
  });
  const card = board.create({ projectDir: home, title: "Login", body: "" });
  board.assign(card.id, { ownerSessionId: OWNER });
  board.move(card.id, "ready", HUMAN);
  board.move(card.id, "in_progress", HUMAN);
  const turn = async () => void (await Promise.all(gates.onTurnEnd(OWNER)));
  return { board, gates, bus, card, answers, calls, envs, told, turn, setFingerprint: (f: string) => (fingerprint = f) };
}

const H: Harness = {
  gates: [
    { name: "typecheck", run: "echo typecheck", timeoutSec: 60, on: ["turn", "review"] },
    { name: "e2e", run: "echo e2e", timeoutSec: 60, on: ["review"] },
  ],
};

describe("de dónde sale el harness", () => {
  test("siempre del checkout del proyecto: un harness debilitado en el worktree del worker no cuenta", async () => {
    const worktree = mkdtempSync(join(tmpdir(), "potion-wt-"));
    const weak: Harness = { gates: [{ name: "nada", run: "echo nada", timeoutSec: 60, on: ["turn", "review"] }] };
    const s = setup((dir) => (dir === worktree ? weak : H), undefined, worktree);
    s.answers.typecheck = { exitCode: 2, output: "error TS2322" };
    await s.turn();
    expect(s.calls).toEqual(["typecheck"]);
    const { done } = s.gates.requestReview(s.card.id, HUMAN);
    await done;
    expect(s.calls).toEqual(["typecheck", "typecheck"]); // para en el primer rojo
    expect(s.board.get(s.card.id).status).toBe("in_progress");
  });
});

describe("lo que el gate sabe de la tarjeta", () => {
  test("con feature map, los gates reciben POTION_CARD_FEATURE (invariants exige ese feature map)", async () => {
    const s = setup(H);
    await s.turn();
    expect(s.envs).toEqual([undefined]);
    s.board.update(s.card.id, { feature: "login" });
    s.setFingerprint("f2");
    await s.turn();
    expect(s.envs.at(-1)).toEqual({ POTION_CARD_FEATURE: "login" });
  });
});

describe("gates al acabar un turno", () => {
  test("solo corren los de 'turn'; un fallo vuelve al worker, cuenta y queda como evidencia log", async () => {
    const s = setup(H);
    s.answers.typecheck = { exitCode: 2, output: "error TS2322" };
    await s.turn();
    expect(s.calls).toEqual(["typecheck"]);
    const card = s.board.get(s.card.id);
    expect(card.gateRun).toMatchObject({ status: "failed", stage: "turn" });
    expect(card.gateFailures).toBe(1);
    expect(card.status).toBe("in_progress");
    expect(s.told).toHaveLength(1);
    expect(s.told[0]!.text).toContain("after your last turn");
    expect(s.told[0]!.text).toContain("error TS2322");
    const log = card.evidence.at(-1)!;
    expect(log.kind).toBe("log");
    expect(existsSync(log.path) && readFileSync(log.path, "utf8")).toContain("error TS2322");
  });

  test("si el código no cambió no repite; un verde de 'turn' no basta para review", async () => {
    const s = setup(H);
    await s.turn();
    await s.turn();
    expect(s.calls).toEqual(["typecheck"]);
    const card = s.board.get(s.card.id);
    expect(card.gateRun).toMatchObject({ status: "passed", stage: "turn" });
    expect(card.gateFailures).toBe(0);
    expect(s.gates.check(card)).toMatchObject({ ok: false, code: "needs_gates" });
  });

  test(`tras ${MAX_TURN_FAILURES} fallos seguidos paran solos; un verde en review los reanuda`, async () => {
    const s = setup(H);
    s.answers.typecheck = { exitCode: 1, output: "rojo" };
    for (let i = 1; i <= MAX_TURN_FAILURES + 1; i++) {
      s.setFingerprint(`f${i}`);
      await s.turn();
    }
    expect(s.calls).toHaveLength(MAX_TURN_FAILURES);
    expect(s.board.get(s.card.id).comments.at(-1)!.text).toContain("turn checks pause");

    s.answers.typecheck = { exitCode: 0, output: "" };
    await s.gates.requestReview(s.card.id, HUMAN).done;
    expect(s.board.get(s.card.id)).toMatchObject({ status: "review", gateFailures: 0 });
  });
});

describe("worktree limpio sobre main (f31560ab)", () => {
  test("rojo: sin cambios respecto a origin/main se rechaza con la línea clara; verde: con cambio acepta y guarda el HEAD", async () => {
    const dir = "/tmp/potion-wt-f31560ab";
    const s = setup(H, undefined, dir, { head: "abc1234def5678", isClean: true, dirty: false });
    expect(() => s.gates.requestReview(s.card.id, HUMAN)).toThrow(
      `Los gates correrían sobre main sin tu cambio: trabaja en ${dir}`,
    );
    expect(s.board.get(s.card.id).status).toBe("in_progress");
    expect(s.calls).toEqual([]);

    const s2 = setup(H, undefined, undefined, { head: "abc1234def5678", isClean: false, dirty: true });
    await s2.gates.requestReview(s2.card.id, HUMAN).done;
    const green = s2.board.get(s2.card.id);
    expect(green.status).toBe("review");
    expect(green.gateRun).toMatchObject({ status: "passed", head: "abc1234def5678", dirty: true });
  });

  test("sin guard (sin git o sin origin/main) no bloquea", async () => {
    const s = setup(H);
    await s.gates.requestReview(s.card.id, HUMAN).done;
    expect(s.board.get(s.card.id).status).toBe("review");
  });
});

describe("→ verified con gates", () => {
  test("un PASS sobre código que cambió después de los gates no verifica: se queda en review", async () => {
    const s = setup(H);
    await s.gates.requestReview(s.card.id, HUMAN).done;
    const ev = s.board.attachEvidence(s.card.id, { path: writeLog(s.card), kind: "log" }, HUMAN).evidence.at(-1)!;
    s.setFingerprint("cambiado");
    const after = s.board.submitVerdict(s.card.id, { verdict: "PASS", reason: "ok", evidenceIds: [ev.id] }, { kind: "session", sessionId: "s-rev", personaId: "rev" });
    expect(after.status).toBe("review");
    expect(canMove(after, "verified", HUMAN, undefined, () => s.gates.check(after))).toMatchObject({ ok: false, code: "needs_gates" });

    s.setFingerprint("f1");
    expect(canMove(after, "verified", HUMAN, undefined, () => s.gates.check(after)).ok).toBe(true);
  });
});

describe("FAIL del revisor despierta al worker", () => {
  test("con el motivo y la evidencia citada; si el FAIL es del propio worker, no", async () => {
    const s = setup({ gates: [{ name: "x", run: "echo x", timeoutSec: 60, on: ["review"] }] });
    const told: string[] = [];
    verdictFeedback(s.bus, (id, text) => told.push(`${id}|${text}`));
    await s.gates.requestReview(s.card.id, HUMAN).done;
    const ev = s.board.attachEvidence(s.card.id, { path: writeLog(s.card), kind: "screenshot" }, HUMAN).evidence.at(-1)!;
    s.board.submitVerdict(s.card.id, { verdict: "FAIL", reason: "el menú queda cortado abajo", evidenceIds: [ev.id] }, HUMAN);
    await Promise.resolve();
    expect(told).toHaveLength(1);
    expect(told[0]).toStartWith(`${OWNER}|`);
    expect(told[0]).toContain("el menú queda cortado abajo");
    expect(told[0]).toContain(ev.path);

    const card = s.board.get(s.card.id);
    expect(rejectionPrompt(card, card.verdicts.at(-1)!)).toContain("back in progress");
  });
});

describe("prompt del revisor", () => {
  test("le da los gates y le quita decidir si compila", () => {
    const s = setup(H);
    const card: Card = { ...s.board.get(s.card.id), gateRun: { status: "passed", stage: "review", steps: [{ name: "typecheck", status: "passed" }], startedAt: 1 } };
    const p = reviewPrompt(card, "material");
    expect(p).toContain("## Gates (passed)");
    expect(p).toContain("- typecheck: passed");
    expect(p).toContain("casos borde");
    expect(p).not.toContain("PASS solo si la evidencia demuestra");
    expect(reviewPrompt({ ...card, gateRun: undefined }, "m")).toContain("no tiene gates");
    const withHead: Card = { ...card, gateRun: { ...card.gateRun!, head: "abc1234def5678" } };
    expect(reviewPrompt(withHead, "m")).toContain("commit abc1234");
    const dirty: Card = { ...card, gateRun: { ...card.gateRun!, head: "abc1234def5678", dirty: true } };
    expect(reviewPrompt(dirty, "m")).toContain("sin confirmar");
  });
});

describe("volver a correr un gate e historial", () => {
  test("corre solo ese gate, no mueve la tarjeta y no basta para review", async () => {
    const s = setup(H);
    const { card, done } = s.gates.rerunGate(s.card.id, "e2e");
    expect(card.gateRun).toMatchObject({ status: "running", only: "e2e" });
    await done;
    expect(s.calls).toEqual(["e2e"]);
    const after = s.board.get(s.card.id);
    expect(after).toMatchObject({ status: "in_progress", gateRun: { status: "passed", only: "e2e" } });
    expect(s.gates.check(after)).toMatchObject({ ok: false, code: "needs_gates" });
    expect(() => s.gates.rerunGate(s.card.id, "nope")).toThrow(/no gate named "nope"/);
  });

  test(`guarda las últimas ${GATE_HISTORY} pasadas terminadas, la más reciente al final`, async () => {
    const s = setup(H);
    for (let i = 0; i < GATE_HISTORY + 2; i++) await s.gates.rerunGate(s.card.id, i % 2 ? "e2e" : "typecheck").done;
    const history = s.board.get(s.card.id).gateHistory!;
    expect(history).toHaveLength(GATE_HISTORY);
    expect(history.every((r) => r.status !== "running")).toBe(true);
    expect(history.at(-1)!.only).toBe("e2e");
  });
});

describe("evidencia de pasadas de gates", () => {
  test("una pasada verde adjunta un único log con todos los gates, su comando, exitCode 0, duración y final de salida", async () => {
    let clock = 1_000;
    const s = setup(H, () => (clock += 50));
    s.answers.typecheck = { exitCode: 0, output: "x".repeat(OUTPUT_TAIL) + "0 type errors" };
    s.answers.e2e = { exitCode: 0, output: "12 passed" };

    await s.gates.requestReview(s.card.id, HUMAN).done;

    const card = s.board.get(s.card.id);
    expect(card.status).toBe("review");
    expect(card.evidence).toHaveLength(1);
    const ev = card.evidence[0]!;
    expect(ev.kind).toBe("log");
    expect(basename(ev.path)).toBe(`gates-passed-${card.gateRun!.startedAt}.log`);
    expect(existsSync(ev.path)).toBe(true);

    const content = readFileSync(ev.path, "utf8");
    expect(content).toContain("=== typecheck ===");
    expect(content).toContain("command: echo typecheck");
    expect(content).toContain("=== e2e ===");
    expect(content).toContain("command: echo e2e");
    expect(content.match(/exitCode: 0/g)).toHaveLength(2);
    expect(content.match(/durationMs: 50/g)).toHaveLength(2);
    expect(content).toContain("0 type errors");
    expect(content).toContain("12 passed");
    // El principio de la salida larga queda recortado a OUTPUT_TAIL.
    expect(content.length).toBeLessThan(OUTPUT_TAIL + 500);
  });

  test(`con ${MAX_PASSED_LOGS + 1} pasadas verdes quedan ${MAX_PASSED_LOGS} y se borran las anteriores (los fallos no se tocan)`, async () => {
    let clock = 10_000;
    const s = setup(H, () => (clock += 100));

    // Primero un fallo: su log debe sobrevivir a la rotación de pasadas verdes.
    s.answers.e2e = { exitCode: 1, output: "e2e boom" };
    await s.gates.requestReview(s.card.id, HUMAN).done;
    const failLog = s.board.get(s.card.id).evidence[0]!;
    expect(basename(failLog.path)).toStartWith("gate-e2e-");

    // Ahora 4 pasadas verdes distintas.
    s.answers.e2e = { exitCode: 0, output: "e2e ok" };
    const passedPaths: string[] = [];
    for (let i = 1; i <= MAX_PASSED_LOGS + 1; i++) {
      s.setFingerprint(`f-pass-${i}`);
      if (s.board.get(s.card.id).status === "review") s.board.move(s.card.id, "in_progress", HUMAN);
      await s.gates.requestReview(s.card.id, HUMAN).done;
      passedPaths.push(s.board.get(s.card.id).evidence.at(-1)!.path);
    }

    const card = s.board.get(s.card.id);
    const passedEvidence = card.evidence.filter((e) => basename(e.path).startsWith("gates-passed-"));
    expect(passedEvidence).toHaveLength(MAX_PASSED_LOGS);
    expect(passedEvidence.map((e) => e.path)).toEqual(passedPaths.slice(1));
    expect(existsSync(passedPaths[0]!)).toBe(false);
    for (const kept of passedPaths.slice(1)) expect(existsSync(kept)).toBe(true);

    // El log del fallo sigue en la tarjeta y en disco.
    expect(card.evidence.some((e) => e.id === failLog.id)).toBe(true);
    expect(existsSync(failLog.path)).toBe(true);
  });

  test("una pasada fallida sigue adjuntando solo el log del gate que falló", async () => {
    const s = setup(H);
    s.answers.typecheck = { exitCode: 0, output: "typecheck ok" };
    s.answers.e2e = { exitCode: 2, output: "AssertionError in e2e" };

    await s.gates.requestReview(s.card.id, HUMAN).done;

    const card = s.board.get(s.card.id);
    expect(card.status).toBe("in_progress");
    expect(card.evidence).toHaveLength(1);
    const ev = card.evidence[0]!;
    expect(ev.kind).toBe("log");
    expect(basename(ev.path)).toStartWith("gate-e2e-");
    expect(basename(ev.path)).not.toStartWith("gates-passed-");
    const content = readFileSync(ev.path, "utf8");
    expect(content).toContain("AssertionError in e2e");
    expect(content).not.toContain("typecheck ok");
  });
});

/** Un archivo de evidencia dentro de la carpeta de la tarjeta. */
function writeLog(card: Card): string {
  const path = join(card.projectDir, `ev-${Math.random().toString(36).slice(2)}.png`);
  writeFileSync(path, "x");
  return path;
}
