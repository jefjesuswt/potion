import { afterEach, describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { BoardError } from "../src/board/board-service.ts";
import { canMove, statusAfterVerdict } from "../src/board/card-rules.ts";
import { EvidenceLinks } from "../src/board/evidence-links.ts";
import type { Actor, Card } from "../src/protocol/index.ts";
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
