import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BoardError } from "../src/board/board-service.ts";
import { parseReview } from "../src/board/card-review.ts";
import { canMove, statusAfterVerdict } from "../src/board/card-rules.ts";
import { EvidenceLinks } from "../src/board/evidence-links.ts";
import type { Actor, Card } from "../src/protocol/index.ts";
import { FakeRuntime } from "./fakes/fake-runtime.ts";
import { startTestHub } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

const HUMAN: Actor = { kind: "human" };
const OWNER: Actor = { kind: "session", sessionId: "s-owner", personaId: "kai" };
const OTHER: Actor = { kind: "session", sessionId: "s-vera", personaId: "vera" };

const card = (over: Partial<Card> = {}): Card => ({
  id: "c1",
  projectDir: "/p",
  title: "t",
  body: "",
  status: "review",
  ownerSessionId: "s-owner",
  assignees: [],
  evidence: [{ id: "e1", path: "/p/shot.png", kind: "screenshot", addedBy: OTHER, addedAt: 1 }],
  verdicts: [],
  comments: [],
  createdAt: 1,
  updatedAt: 1,
  ...over,
});
const pass = (by: Actor, evidenceIds = ["e1"]) => ({ id: "v", verdict: "PASS" as const, reason: "ok", evidenceIds, by, createdAt: 2 });

describe("card-rules", () => {
  test("flujo normal y saltos prohibidos con explicación", () => {
    expect(canMove(card({ status: "backlog" }), "ready", HUMAN).ok).toBe(true);
    const jump = canMove(card({ status: "backlog" }), "done", HUMAN);
    expect(jump).toMatchObject({ ok: false, code: "transition" });
  });

  test("→ verified exige PASS de alguien que no sea el owner, con evidencia", () => {
    expect(canMove(card(), "verified", HUMAN)).toMatchObject({ ok: false, code: "needs_pass" });
    expect(canMove(card({ verdicts: [pass(OWNER)] }), "verified", HUMAN)).toMatchObject({ ok: false, code: "needs_pass" });
    expect(canMove(card({ verdicts: [pass(OTHER, [])] }), "verified", HUMAN)).toMatchObject({ ok: false, code: "needs_pass" });
    expect(canMove(card({ verdicts: [pass(OTHER)] }), "verified", HUMAN).ok).toBe(true);
    expect(canMove(card({ verdicts: [pass(HUMAN)] }), "verified", HUMAN).ok).toBe(true);
  });

  test("con feature map, el PASS de un agente tiene que citar captura o video; el tuyo no", () => {
    const log = { id: "e2", path: "/p/gates.log", kind: "log" as const, addedBy: OTHER, addedAt: 1 };
    const ui = (verdict: ReturnType<typeof pass>) => card({ feature: "login", evidence: [...card().evidence, log], verdicts: [verdict] });
    expect(canMove(ui(pass(OTHER, ["e2"])), "verified", HUMAN)).toMatchObject({ ok: false, code: "needs_pass" });
    expect(canMove(ui(pass(OTHER, ["e1", "e2"])), "verified", HUMAN).ok).toBe(true);
    expect(canMove(ui(pass(HUMAN, ["e2"])), "verified", HUMAN).ok).toBe(true);
  });

  test("sin harness (needs_human) se entra en review, pero solo una persona verifica", () => {
    const noHarness = () => ({ ok: false as const, code: "needs_human" as const, reason: "no gates" });
    expect(canMove(card({ status: "in_progress" }), "review", OWNER, undefined, noHarness).ok).toBe(true);
    expect(canMove(card({ verdicts: [pass(OTHER)] }), "verified", OTHER, undefined, noHarness)).toMatchObject({ ok: false, code: "needs_human" });
    expect(canMove(card({ verdicts: [pass(OTHER)] }), "verified", HUMAN, undefined, noHarness).ok).toBe(true);
  });

  test("el revisor sin herramientas que no cita evidencia deja el PASS sin evidencia (no se le pone toda)", () => {
    expect(parseReview('{"verdict":"PASS","reason":"ok"}', card())).toMatchObject({ verdict: "PASS", evidenceIds: [] });
    expect(parseReview('{"verdict":"PASS","reason":"ok","evidenceIds":["e1","x"]}', card())).toMatchObject({ evidenceIds: ["e1"] });
  });

  test("→ done solo lo hace el humano; → blocked exige motivo", () => {
    expect(canMove(card({ status: "verified" }), "done", OTHER)).toMatchObject({ ok: false, code: "needs_human" });
    expect(canMove(card({ status: "verified" }), "done", HUMAN).ok).toBe(true);
    expect(canMove(card(), "blocked", HUMAN)).toMatchObject({ ok: false, code: "needs_reason" });
    expect(canMove(card(), "blocked", HUMAN, "falta el emulador").ok).toBe(true);
  });

  test("los veredictos mueven la tarjeta: FAIL → en curso, BLOCKED → bloqueada, PASS ajeno → verificada", () => {
    const v = (verdict: "PASS" | "FAIL" | "BLOCKED", by = OTHER) => ({ ...pass(by), verdict });
    expect(statusAfterVerdict(card({ verdicts: [v("FAIL")] }))).toBe("in_progress");
    expect(statusAfterVerdict(card({ verdicts: [v("BLOCKED")] }))).toBe("blocked");
    expect(statusAfterVerdict(card({ verdicts: [v("PASS")] }))).toBe("verified");
    expect(statusAfterVerdict(card({ verdicts: [v("PASS", OWNER)] }))).toBeNull();
  });
});

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

describe("tablero por WebSocket", () => {
  test("una tarjeta recorre el tablero; el guardrail explica por qué no puede saltarse la verificación", async () => {
    current = await startTestHub();
    const { client, projectDir } = current;
    const created = (await client.request("card.create", { projectDir, title: "Pantalla de login" })) as Card;
    expect(created.status).toBe("backlog");
    await client.waitFor("board.changed", (c) => c.id === created.id);

    for (const to of ["ready", "in_progress", "review"] as const) await client.request("card.move", { cardId: created.id, to });
    expect(await rejectionOf(client.request("card.move", { cardId: created.id, to: "verified" }))).toMatchObject({ code: "needs_pass" });

    writeFileSync(join(projectDir, "login.png"), "png");
    const withEvidence = (await client.request("evidence.attach", { cardId: created.id, path: "login.png", kind: "screenshot" })) as Card;
    const evidenceId = withEvidence.evidence[0]!.id;
    const verified = (await client.request("verdict.submit", { cardId: created.id, verdict: "PASS", reason: "se ve bien", evidenceIds: [evidenceId] })) as Card;
    expect(verified.status).toBe("verified");

    const done = (await client.request("card.move", { cardId: created.id, to: "done" })) as Card;
    expect(done.status).toBe("done");
    const board = (await client.request("board.get", { projectDir })) as Card[];
    expect(board.map((c) => c.status)).toEqual(["done"]);
  });

  test("FAIL devuelve a en curso; BLOCKED bloquea con su motivo; el owner debe ser una sesión real", async () => {
    current = await startTestHub();
    const { client, projectDir } = current;
    const c = (await client.request("card.create", { projectDir, title: "Bug" })) as Card;
    for (const to of ["ready", "in_progress", "review"] as const) await client.request("card.move", { cardId: c.id, to });
    const failed = (await client.request("verdict.submit", { cardId: c.id, verdict: "FAIL", reason: "no reproduce" })) as Card;
    expect(failed.status).toBe("in_progress");
    const blocked = (await client.request("verdict.submit", { cardId: c.id, verdict: "BLOCKED", reason: "kvm-turn ocupado" })) as Card;
    expect(blocked).toMatchObject({ status: "blocked", blockedReason: "kvm-turn ocupado" });
    expect(await rejectionOf(client.request("card.assign", { cardId: c.id, ownerSessionId: "no-existe" }))).toMatchObject({ code: "not_found" });
    expect(await rejectionOf(client.request("evidence.attach", { cardId: c.id, path: "nada.png", kind: "screenshot" }))).toMatchObject({ code: "not_found" });
  });

  test("evidence.link da un enlace firmado que sirve el archivo (con Range, para el video); alterado, no", async () => {
    current = await startTestHub();
    const { client, projectDir, hub } = current;
    const c = (await client.request("card.create", { projectDir, title: "Video" })) as Card;
    writeFileSync(join(projectDir, "flow.mp4"), "0123456789abcdef");
    const ev = ((await client.request("evidence.attach", { cardId: c.id, path: "flow.mp4", kind: "video" })) as Card).evidence[0]!;

    const { path } = (await client.request("evidence.link", { cardId: c.id, evidenceId: ev.id })) as { path: string };
    const base = `http://${hub.server.hostname}:${hub.server.port}`;
    const res = await fetch(base + path, { headers: { Range: "bytes=2-5" } });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-type")).toBe("video/mp4");
    expect(await res.text()).toBe("2345");

    expect((await fetch(base + path.replace(/sig=[0-9a-f]/, "sig=x"))).status).toBe(403);
    expect((await fetch(base + path.replace(/ev=[^&]+/, "ev=otra"))).status).toBe(403);
    expect(await rejectionOf(client.request("evidence.link", { cardId: c.id, evidenceId: "no-existe" }))).toMatchObject({ code: "not_found" });
  });
});

describe("card.review: revisor sin herramientas del hub (opencode)", () => {
  const reviewHub = async () => {
    const opencode = new FakeRuntime({ capabilities: { hubTools: false, steer: false } });
    current = await startTestHub({ extraRuntimes: { opencode } });
    const { client, projectDir } = current;
    const c = (await client.request("card.create", { projectDir, title: "Menú al elegido", body: "Baja al modelo elegido" })) as Card;
    for (const to of ["ready", "in_progress", "review"] as const) await client.request("card.move", { cardId: c.id, to });
    writeFileSync(join(projectDir, "menu.log"), "ok");
    const ev = ((await client.request("evidence.attach", { cardId: c.id, path: "menu.log", kind: "log" })) as Card).evidence[0]!;
    return { client, opencode, card: c, ev };
  };

  test("lanza la sesión de Rex sin herramientas del hub y con punteros a la evidencia", async () => {
    const { client, opencode, card: c, ev } = await reviewHub();
    const session = (await client.request("card.review", { cardId: c.id, personaId: "rex" })) as { id: string; personaId: string };
    expect(session.personaId).toBe("rex");
    const rex = opencode.last;
    expect(rex.sent[0]!.text).toContain(`${ev.id} [log]`);
    // El revisor no necesita herramientas: el contenido de la evidencia de texto va en el prompt.
    expect(rex.sent[0]!.text).toContain("```\nok\n```");
    expect(rex.spec.hubTools).toEqual([]);
    expect(rex.spec.projectDir).toBe(current!.projectDir);
  });

  test("revisa en la carpeta del autor (su worktree), donde están el cambio y la evidencia", async () => {
    const { client, opencode, card: c } = await reviewHub();
    const worktree = join(current!.projectDir, "wt");
    mkdirSync(worktree);
    const author = (await client.request("session.start", { personaId: "kai", projectDir: worktree })) as { id: string };
    await client.request("card.assign", { cardId: c.id, ownerSessionId: author.id });
    await client.request("card.review", { cardId: c.id, personaId: "rex" });
    expect(opencode.last.spec.projectDir).toBe(worktree);
  });

  test("tras el formato pedido queda el PASS; sin harness, solo una persona la da por verificada", async () => {
    const { client, opencode, card: c, ev } = await reviewHub();
    const session = (await client.request("card.review", { cardId: c.id, personaId: "rex" })) as { id: string; personaId: string };
    const rex = opencode.last;

    // Primero no da el formato: no hay veredicto y queda un comentario; al insistir, sí.
    rex.reply("Lo miré y parece bien.");
    const nudged = await client.waitFor("board.changed", (b) => b.id === c.id && b.comments.length === 1);
    expect(nudged.verdicts).toEqual([]);
    rex.reply(`Revisado.\n{"verdict":"PASS","reason":"El log muestra el menú en el elegido.","evidenceIds":["${ev.id}","inventada"]}`);
    const judged = await client.waitFor("board.changed", (b) => b.id === c.id && b.verdicts.length > 0);
    expect(judged.verdicts.at(-1)).toMatchObject({ verdict: "PASS", evidenceIds: [ev.id], by: { kind: "session", sessionId: session.id, personaId: "rex" } });
    expect(judged.status).toBe("review"); // nada ejecutó el código: el PASS de un LLM no basta
    expect(judged.comments.at(-1)!.text).toContain("stays in review: This project has no gates");
    expect(((await client.request("card.move", { cardId: c.id, to: "verified" })) as Card).status).toBe("verified");
  });

  test("solo tarjetas en review; un FAIL la devuelve a en curso", async () => {
    const { client, opencode, card: c } = await reviewHub();
    const other = (await client.request("card.create", { projectDir: current!.projectDir, title: "En backlog" })) as Card;
    expect(await rejectionOf(client.request("card.review", { cardId: other.id, personaId: "rex" }))).toMatchObject({ code: "transition" });
    await client.request("card.review", { cardId: c.id, personaId: "rex" });
    opencode.last.reply('{"verdict":"FAIL","reason":"No se ve el modelo elegido."}');
    expect((await client.waitFor("board.changed", (b) => b.id === c.id && b.verdicts.length > 0)).status).toBe("in_progress"); expect(current!.hub.board.get(c.id).verdicts.at(-1)?.verdict).toBe("FAIL");
  });
});

describe("EvidenceLinks", () => {
  test("el enlace caduca; si el archivo desaparece, 404", async () => {
    let now = 1_000;
    let file: string | null = join(import.meta.dir, "board.test.ts");
    const board = {
      evidenceFile: () => {
        if (!file) throw new BoardError("not_found", "gone");
        return file;
      },
    };
    const links = new EvidenceLinks({ board, secret: "s", ttlMs: 60_000, now: () => now });
    const { path, expiresAt } = links.link("c1", "e1");
    expect(expiresAt).toBe(61_000);
    const get = () => links.route().handle(new Request("http://hub" + path));
    expect((await get()).status).toBe(200);
    file = null;
    expect((await get()).status).toBe(404);
    now = 61_001;
    expect((await get()).status).toBe(410);
  });
});

describe("cola de sesiones", () => {
  test("sin hueco, la sesión queda en cola y arranca sola cuando otra se detiene", async () => {
    current = await startTestHub({ maxConcurrentSessions: 1 });
    const { client, runtime, projectDir } = current;
    // Con un turno en curso: una sesión idle se pausaría para dejar sitio (concurrency.test.ts).
    const first = (await client.request("session.start", { personaId: "kai", projectDir, text: "trabaja" })) as { id: string };
    const second = (await client.request("session.start", { personaId: "kai", projectDir, text: "cuando puedas" })) as { id: string; state: string };
    expect(second.state).toBe("queued");
    expect(runtime.sessions.length).toBe(1);
    expect((await client.waitFor("notice")).message).toContain("queued (position 1)");
    expect(await rejectionOf(client.request("session.send", { sessionId: second.id, text: "x" }))).toMatchObject({ code: "not_live" });

    await client.request("session.stop", { sessionId: first.id });
    await client.waitFor("session.status", (p) => p.sessionId === second.id && p.state === "running");
    expect(runtime.sessions.length).toBe(2);
    expect(runtime.last.sent).toEqual([{ text: "cuando puedas", mode: "steer" }]);
  });

  test("detener una sesión en cola la saca de la cola; sin sesiones vivas que liberen hueco, se rechaza", async () => {
    current = await startTestHub({ maxConcurrentSessions: 1 });
    const { client, runtime, projectDir } = current;
    const first = (await client.request("session.start", { personaId: "kai", projectDir, text: "trabaja" })) as { id: string };
    const queued = (await client.request("session.start", { personaId: "kai", projectDir })) as { id: string };
    await client.request("session.stop", { sessionId: queued.id });
    await client.request("session.stop", { sessionId: first.id });
    expect(runtime.sessions.length).toBe(1);
    current.client.close();
    await current.hub.close();

    current = await startTestHub({ freeMemoryMb: 100 });
    expect(await rejectionOf(current.client.request("session.start", { personaId: "kai", projectDir: current.projectDir }))).toMatchObject({ code: "capacity" });
  });
});
