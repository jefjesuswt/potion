import { afterEach, describe, expect, test } from "bun:test";
import { BoardService } from "../src/board/board-service.ts";
import { CardRepository } from "../src/store/card-repository.ts";
import { openDatabase } from "../src/store/database.ts";
import { createHubBus } from "../src/hub-events.ts";
import type { Card } from "../src/protocol/index.ts";
import { startTestHub } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

const DAY = 86_400_000;
const HUMAN = { kind: "human" } as const;

const NOW = 30 * DAY;

function seed(cards: Partial<Card>[]): { board: BoardService; now: number } {
  const now = NOW;
  const db = openDatabase(":memory:");
  const repo = new CardRepository(db);
  let n = 0;
  for (const over of cards) {
    const id = over.id ?? `c${n++}`;
    repo.save({
      title: id,
      body: "",
      status: "backlog",
      assignees: [],
      evidence: [],
      verdicts: [],
      comments: [],
      createdAt: 0,
      updatedAt: 0,
      ...over,
      // `...over` manda, pero id/projectDir siempre presentes.
      id,
      projectDir: over.projectDir ?? "/p",
    });
  }
  const board = new BoardService({
    cards: repo,
    sessions: { exists: () => true },
    personas: { exists: () => true },
    evidenceRoots: [],
    bus: createHubBus(),
    now: () => now,
  });
  return { board, now };
}

describe("archivo de tarjetas (servicio)", () => {
  test("el barrido archiva a los 7 días y no antes", () => {
    const { board } = seed([
      { id: "vieja", status: "done", updatedAt: NOW - 8 * DAY },
      { id: "nueva", status: "done", updatedAt: NOW - 6 * DAY },
      { id: "casi", status: "done", updatedAt: NOW - 7 * DAY },
    ]);
    const archived = board.sweepArchivable(7, NOW);
    expect(archived.map((c) => c.id).sort()).toEqual(["casi", "vieja"]);
    expect(board.list().map((c) => c.id)).toEqual(["nueva"]);
    expect(board.archived().map((c) => c.id).sort()).toEqual(["casi", "vieja"]);
    for (const c of archived) expect(c.archivedAt).toBe(NOW);
  });

  test("el plazo es configurable y no archiva fuera de done", () => {
    const { board } = seed([
      { id: "done8", status: "done", updatedAt: NOW - 8 * DAY },
      { id: "review30", status: "review", updatedAt: NOW - 30 * DAY },
      { id: "prog30", status: "in_progress", updatedAt: NOW - 30 * DAY },
    ]);
    expect(board.sweepArchivable(30, NOW)).toEqual([]);
    expect(board.sweepArchivable(7, NOW).map((c) => c.id)).toEqual(["done8"]);
  });

  test("el barrido periodico archiva sin reiniciar: done, pasa el tiempo, barre otra vez", () => {
    let now = 10 * DAY;
    const db = openDatabase(":memory:");
    const repo = new CardRepository(db);
    repo.save({
      id: "d", projectDir: "/p", title: "d", body: "", status: "done",
      assignees: [], evidence: [], verdicts: [], comments: [], createdAt: now, updatedAt: now,
    });
    const board = new BoardService({
      cards: repo, sessions: { exists: () => true }, personas: { exists: () => true },
      evidenceRoots: [], bus: createHubBus(), now: () => now,
    });
    // Arranque: aún no tiene 7 días.
    expect(board.sweepArchivable(7, now)).toEqual([]);
    // Una hora después (el intervalo): sigue sin tenerlos.
    now += 3_600_000;
    expect(board.sweepArchivable(7, now)).toEqual([]);
    // 8 días después: el mismo barrido la archiva, sin reiniciar nada.
    now += 8 * DAY;
    expect(board.sweepArchivable(7, now).map((c) => c.id)).toEqual(["d"]);
    expect(board.list()).toEqual([]);
  });

  test("archivar exige done; desarchivar vuelve a done", () => {
    const { board } = seed([
      { id: "r", status: "review", updatedAt: 1 },
      { id: "d", status: "done", updatedAt: 1 },
    ]);
    expect(() => board.archive("r")).toThrow("Only done, blocked or backlog cards");
    const archived = board.archive("d");
    expect(archived.archivedAt).toBeGreaterThan(0);
    expect(board.list().map((c) => c.id)).toEqual(["r"]);
    expect(board.archived().map((c) => c.id)).toEqual(["d"]);
    const back = board.unarchive("d");
    expect(back.status).toBe("done");
    expect(back.archivedAt).toBeUndefined();
    expect(board.list().map((c) => c.id).sort()).toEqual(["d", "r"]);
  });

  test("mover una archivada se rechaza hasta desarchivarla", () => {
    const { board } = seed([{ id: "d", status: "done", updatedAt: 1 }]);
    board.archive("d");
    expect(() => board.move("d", "ready", HUMAN)).toThrow("archived");
    // El tablero por proyecto tampoco lista archivadas.
    expect(board.list("/p")).toEqual([]);
    expect(board.archived("/p").map((c) => c.id)).toEqual(["d"]);
    expect(board.archived("/otro")).toEqual([]);
  });
});

describe("archivo de tarjetas (protocolo)", () => {
  test("archive/unarchive/archived por WebSocket; board.get no lista archivadas", async () => {
    current = await startTestHub();
    const { client, projectDir } = current;
    const created = (await client.request("card.create", { projectDir, title: "vieja" })) as Card;
    for (const to of ["ready", "in_progress", "review"] as const) await client.request("card.move", { cardId: created.id, to });
    expect(await rejectionOf(client.request("card.archive", { cardId: created.id }))).toMatchObject({ code: "not_done" });
    const { writeFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    writeFileSync(join(projectDir, "shot.png"), "png");
    const withEv = (await client.request("evidence.attach", { cardId: created.id, path: "shot.png", kind: "screenshot" })) as Card;
    await client.request("verdict.submit", { cardId: created.id, verdict: "PASS", reason: "ok", evidenceIds: [withEv.evidence[0]!.id] });
    await client.request("card.move", { cardId: created.id, to: "done" });
    const archived = (await client.request("card.archive", { cardId: created.id })) as Card;
    expect(archived.archivedAt).toBeGreaterThan(0);
    expect(((await client.request("board.get", { projectDir })) as Card[]).map((c) => c.id)).not.toContain(created.id);
    expect(((await client.request("board.archived", { projectDir })) as Card[]).map((c) => c.id)).toContain(created.id);
    const back = (await client.request("card.unarchive", { cardId: created.id })) as Card;
    expect(back.status).toBe("done");
    expect(back.archivedAt).toBeUndefined();
    expect(((await client.request("board.get", { projectDir })) as Card[]).map((c) => c.id)).toContain(created.id);
  });

  test("archive con motivo en blocked por WebSocket; unarchive devuelve a blocked", async () => {
    current = await startTestHub();
    const { client, projectDir } = current;
    const created = (await client.request("card.create", { projectDir, title: "abandonada" })) as Card;
    await client.request("card.move", { cardId: created.id, to: "blocked", reason: "abandonada" });
    const archived = (await client.request("card.archive", { cardId: created.id, reason: "ya se hizo por otra vía" })) as Card;
    expect(archived.archivedAt).toBeGreaterThan(0);
    expect(archived.archiveReason).toBe("ya se hizo por otra vía");
    expect(((await client.request("board.get", { projectDir })) as Card[]).map((c) => c.id)).not.toContain(created.id);
    expect(((await client.request("board.archived", { projectDir })) as Card[]).map((c) => c.id)).toContain(created.id);
    const back = (await client.request("card.unarchive", { cardId: created.id })) as Card;
    expect(back.status).toBe("blocked");
    expect(back.archivedAt).toBeUndefined();
  });

  test("archive rechaza in_progress por WebSocket", async () => {
    current = await startTestHub();
    const { client, projectDir } = current;
    const created = (await client.request("card.create", { projectDir, title: "curso" })) as Card;
    await client.request("card.move", { cardId: created.id, to: "ready" });
    await client.request("card.move", { cardId: created.id, to: "in_progress" });
    expect(await rejectionOf(client.request("card.archive", { cardId: created.id }))).toMatchObject({ code: "not_done" });
  });
});

describe("archivar bloqueadas o en backlog (descartar, servicio)", () => {
  test("archive acepta blocked y backlog, y guarda el motivo", () => {
    const { board } = seed([
      { id: "b", status: "blocked", updatedAt: 1 },
      { id: "l", status: "backlog", updatedAt: 1 },
    ]);
    const ab = board.archive("b", "ya se hizo por otra vía");
    expect(ab.archivedAt).toBeGreaterThan(0);
    expect(ab.archiveReason).toBe("ya se hizo por otra vía");
    const al = board.archive("l");
    expect(al.archivedAt).toBeGreaterThan(0);
    expect(al.archiveReason).toBeUndefined();
    expect(board.list()).toEqual([]);
    expect(board.archived().map((c) => c.id).sort()).toEqual(["b", "l"]);
  });

  test("archive rechaza in_progress, review, ready y verified", () => {
    const { board } = seed([
      { id: "p", status: "in_progress", updatedAt: 1 },
      { id: "r", status: "review", updatedAt: 1 },
      { id: "y", status: "ready", updatedAt: 1 },
      { id: "v", status: "verified", updatedAt: 1 },
    ]);
    for (const id of ["p", "r", "y", "v"]) expect(() => board.archive(id)).toThrow("Only done, blocked or backlog");
    expect(board.list()).toHaveLength(4);
    expect(board.archived()).toEqual([]);
  });

  test("unarchive devuelve al estado anterior y limpia el archivo", () => {
    const { board } = seed([
      { id: "b", status: "blocked", updatedAt: 1 },
      { id: "d", status: "done", updatedAt: 1 },
    ]);
    board.archive("b", "duplicada");
    const back = board.unarchive("b");
    expect(back.status).toBe("blocked");
    expect(back.archivedAt).toBeUndefined();
    expect(back.archiveReason).toBeUndefined();
    board.archive("d");
    expect(board.unarchive("d").status).toBe("done");
    expect(board.list().map((c) => c.id).sort()).toEqual(["b", "d"]);
  });
});
