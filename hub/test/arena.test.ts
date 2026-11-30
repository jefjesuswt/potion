import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ArenaService } from "../src/board/arena-service.ts";
import { BoardService } from "../src/board/board-service.ts";
import { blindJudge } from "../src/evals/blind-judge.ts";
import { createHubBus } from "../src/hub-events.ts";
import type { GateRun, SessionEvent } from "../src/protocol/index.ts";
import { runCommand } from "../src/shared/run-command.ts";
import { CardRepository } from "../src/store/card-repository.ts";
import { openDatabase } from "../src/store/database.ts";
import { WorktreeManager } from "../src/workspace/worktree-manager.ts";

const HUMAN = { kind: "human" } as const;
const run = (status: GateRun["status"]): GateRun => ({ status, stage: "review", steps: [{ name: "tests", status }], startedAt: 1, finishedAt: 2 });

/** Tablero real en memoria; sesiones, worktrees, gates y juez falsos. */
function setup(opts: { gates?: Record<string, GateRun["status"]>; judge?: (prompt: string) => string } = {}) {
  const bus = createHubBus();
  const board = new BoardService({ cards: new CardRepository(openDatabase(":memory:")), sessions: { exists: () => true }, personas: { exists: () => true }, evidenceRoots: [], bus });
  const started: { personaId: string; projectDir: string; text: string }[] = [];
  const stopped: string[] = [];
  const removed: string[] = [];
  const prompts: string[] = [];
  let n = 0;
  const arena = new ArenaService({
    board,
    sessions: {
      start: (i) => (started.push(i), { id: `s-${i.personaId}`, personaId: i.personaId } as never),
      stop: (id) => void stopped.push(id),
    },
    worktrees: { create: (_repo, id) => ({ dir: `/wt/${id}`, branch: `potion/${id}` }), remove: (_repo, wt) => void removed.push(wt.branch) },
    gates: async (dir) => (opts.gates?.[dir] ? run(opts.gates[dir]!) : undefined),
    git: { changes: () => ({ projectDir: "", isGit: true, branch: null, worktree: false, files: [{ path: "a.ts", status: "M", added: 3, removed: 1 }] }), diff: () => "diff" },
    ask: async (_judge, prompt) => (prompts.push(prompt), opts.judge ? opts.judge(prompt) : '{"A":{"score":4,"reason":"meh"},"B":{"score":9,"reason":"bien"},"winner":"B"}'),
    defaultJudge: () => "rex",
    bus,
    newId: () => `a${++n}`,
    random: () => 0.1, // deja el orden: A = primer intento, B = segundo
  });
  arena.start();
  const card = board.create({ projectDir: "/repo", title: "Login con emails", body: "Que acepte +alias" });
  const turnEnd = async (sessionId: string) => {
    bus.emit("session.event", { seq: null, ts: 0, sessionId, event: { kind: "turn_end", outcome: "success" } as SessionEvent });
    await Bun.sleep(5);
  };
  return { board, arena, card, started, stopped, removed, prompts, turnEnd };
}

describe("arena", () => {
  test("start lanza un intento por persona, cada uno en su worktree, sin decirle que compite", () => {
    const t = setup();
    const c = t.arena.open(t.card.id, ["nova", "kai"], undefined, HUMAN);
    expect(t.started.map((s) => [s.personaId, s.projectDir])).toEqual([["nova", "/wt/a1"], ["kai", "/wt/a2"]]);
    expect(t.started[0]!.text).toContain("Login con emails");
    expect(t.started[0]!.text.toLowerCase()).not.toContain("arena");
    expect(c.arena).toMatchObject({ status: "running", judgePersonaId: "rex" });
    expect(c.arena!.attempts.map((a) => a.branch)).toEqual(["potion/a1", "potion/a2"]);
  });

  test("valida: 2 o 3 personas distintas, desde Backlog o Ready, una arena a la vez", () => {
    const t = setup();
    expect(() => t.arena.open(t.card.id, ["nova", "nova"], undefined, HUMAN)).toThrow("2 or 3");
    expect(() => t.arena.open(t.card.id, ["a", "b", "c", "d"], undefined, HUMAN)).toThrow("2 or 3");
    t.arena.open(t.card.id, ["nova", "kai"], undefined, HUMAN);
    expect(() => t.arena.open(t.card.id, ["nova", "kai"], undefined, HUMAN)).toThrow("already");
  });

  test("cada intento pasa sus gates al acabar; con todos, el juez decide a ciegas", async () => {
    const t = setup({ gates: { "/wt/a1": "passed", "/wt/a2": "passed" } });
    t.arena.open(t.card.id, ["nova", "kai"], undefined, HUMAN);
    await t.turnEnd("s-nova");
    let a = t.board.get(t.card.id).arena!;
    expect(a.status).toBe("running");
    expect(a.attempts[0]).toMatchObject({ status: "done", gateRun: { status: "passed" }, added: 3, removed: 1 });
    expect(t.prompts).toEqual([]);

    await t.turnEnd("s-kai");
    a = t.board.get(t.card.id).arena!;
    expect(a.status).toBe("decided");
    expect(a.winnerId).toBe("a2");
    expect(a.attempts.map((x) => x.score)).toEqual([4, 9]);
    // El juez ve los gates y el diff, nunca quién hizo cada intento.
    expect(t.prompts[0]).toContain("## Gates: passed");
    expect(t.prompts[0]).not.toContain("nova");
  });

  test("el juez solo ve intentos en verde: con uno solo gana sin juez; sin ninguno, no hay ganador", async () => {
    const one = setup({ gates: { "/wt/a1": "failed", "/wt/a2": "passed" } });
    one.arena.open(one.card.id, ["nova", "kai"], undefined, HUMAN);
    await one.turnEnd("s-nova");
    await one.turnEnd("s-kai");
    expect(one.prompts).toEqual([]);
    expect(one.board.get(one.card.id).arena).toMatchObject({ status: "decided", winnerId: "a2" });

    const two = setup({ gates: { "/wt/a1": "failed", "/wt/a2": "passed", "/wt/a3": "passed" } });
    two.arena.open(two.card.id, ["nova", "kai", "ada"], undefined, HUMAN);
    for (const s of ["s-nova", "s-kai", "s-ada"]) await two.turnEnd(s);
    expect(two.prompts).toHaveLength(1);
    expect(two.prompts[0]).not.toContain("## Gates: failed");
    expect(two.prompts[0]).not.toContain("Respuesta C");
    const decided = two.board.get(two.card.id).arena!;
    expect(decided.winnerId).toBe("a3");
    expect(decided.attempts.map((x) => x.score)).toEqual([undefined, 4, 9]);

    const none = setup({ gates: { "/wt/a1": "failed", "/wt/a2": "failed" } });
    none.arena.open(none.card.id, ["nova", "kai"], undefined, HUMAN);
    await none.turnEnd("s-nova");
    await none.turnEnd("s-kai");
    expect(none.prompts).toEqual([]);
    expect(none.board.get(none.card.id).arena).toMatchObject({ status: "decided" });
    expect(none.board.get(none.card.id).arena!.error).toBeUndefined(); // no hubo juez que fallara
    expect(none.board.get(none.card.id).arena!.winnerId).toBeUndefined();
  });

  test("si el juez falla, se puede elegir igual", async () => {
    const t = setup({ judge: () => "no sé" });
    t.arena.open(t.card.id, ["nova", "kai"], undefined, HUMAN);
    await t.turnEnd("s-nova");
    await t.turnEnd("s-kai");
    expect(t.board.get(t.card.id).arena).toMatchObject({ status: "decided", error: expect.stringContaining("JSON") });
  });

  test("promote: el ganador pasa a owner y la tarjeta entra en curso; los demás se paran y se borran", () => {
    const t = setup();
    t.arena.open(t.card.id, ["nova", "kai", "ada"], undefined, HUMAN);
    const c = t.arena.promote(t.card.id, "a2", HUMAN);
    expect(c).toMatchObject({ status: "in_progress", ownerSessionId: "s-kai", assignees: ["kai"], arena: { status: "promoted", promotedId: "a2" } });
    expect(t.stopped).toEqual(["s-nova", "s-ada"]);
    expect(t.removed).toEqual(["potion/a1", "potion/a3"]);
  });

  test("discard para y borra todos los intentos", () => {
    const t = setup();
    t.arena.open(t.card.id, ["nova", "kai"], undefined, HUMAN);
    expect(t.arena.discard(t.card.id).arena!.status).toBe("discarded");
    expect(t.removed).toEqual(["potion/a1", "potion/a2"]);
    expect(() => t.arena.discard(t.card.id)).toThrow("no open arena");
  });
});

describe("juicio a ciegas", () => {
  test("con 3 respuestas, la nota vuelve a la suya en cualquier orden", async () => {
    const outputs = ["uno", "dos", "tres"];
    for (const r of [0, 0.5, 0.99]) {
      const j = await blindJudge(async (prompt) => {
        // El juez da 10 a la respuesta "dos", esté en la etiqueta que esté.
        const label = ["A", "B", "C"].find((l) => new RegExp(`## Respuesta ${l}\\n(.*)`).exec(prompt)?.[1] === "dos")!;
        const s = Object.fromEntries(["A", "B", "C"].map((l) => [l, { score: l === label ? 10 : 2, reason: l }]));
        return JSON.stringify({ ...s, winner: label });
      }, { rubric: "r", task: "t", outputs, random: () => r });
      expect(j.winner).toBe(1);
      expect(j.scores.map((s) => s.score)).toEqual([2, 10, 2]);
    }
  });
});

test("WorktreeManager.remove borra el worktree y su rama", () => {
  const root = mkdtempSync(join(tmpdir(), "potion-arena-"));
  const repo = join(root, "repo");
  const git = (...args: string[]) => runCommand(["git", "-C", repo, ...args]);
  runCommand(["git", "init", "-q", repo]);
  writeFileSync(join(repo, "a.txt"), "a");
  git("add", ".");
  git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "init");
  const wm = new WorktreeManager(join(root, "wt"));
  const wt = wm.create(repo, "abc12345");
  expect(git("branch", "--list", wt.branch).out).toContain("potion/abc12345");
  wm.remove(repo, wt);
  expect(git("branch", "--list", wt.branch).out.trim()).toBe("");
  expect(git("worktree", "list").out).not.toContain("abc12345");
});
