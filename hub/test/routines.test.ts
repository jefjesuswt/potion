import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { computeNextRun } from "../src/routines/routine-schedule.ts";
import type { Routine } from "../src/protocol/index.ts";
import type { HubTool } from "../src/runtime/agent-runtime.ts";
import type { FakeSession } from "./fakes/fake-runtime.ts";
import { startTestHub, tempHome } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

async function callTool(session: FakeSession, name: string, args: Record<string, unknown> = {}) {
  const tool = session.spec.hubTools?.find((h: HubTool) => h.name === name);
  if (!tool) throw new Error(`missing tool ${name}`);
  const r = await tool.run(args);
  return { ...r, json: r.isError ? null : JSON.parse(r.text) };
}

describe("computeNextRun", () => {
  test("calcula interval, daily y weekly en hora local", () => {
    const base = new Date(2026, 10, 24, 10, 0, 0, 0).getTime(); // martes 24 nov 2026 10:00
    expect(computeNextRun({ kind: "interval", everyMinutes: 30 }, base)!).toBe(base + 30 * 60_000);

    const sameDay = computeNextRun({ kind: "daily", hour: 15, minute: 30 }, base)!;
    expect(new Date(sameDay).getDate()).toBe(24);
    expect(new Date(sameDay).getHours()).toBe(15);

    const nextDay = computeNextRun({ kind: "daily", hour: 9, minute: 0 }, base)!;
    expect(new Date(nextDay).getDate()).toBe(25);

    const sameWeek = computeNextRun({ kind: "weekly", dayOfWeek: 4, hour: 8, minute: 15 }, base)!; // jueves
    expect(new Date(sameWeek).getDay()).toBe(4);
    expect(new Date(sameWeek).getDate()).toBe(26);

    const nextWeek = computeNextRun({ kind: "weekly", dayOfWeek: 2, hour: 9, minute: 0 }, base)!; // mismo martes, hora ya pasada
    expect(new Date(nextWeek).getDay()).toBe(2);
    expect(new Date(nextWeek).getDate()).toBe(1); // 1 dic
  });
});

describe("rutinas (protocolo, scheduler, SQLite y MCP)", () => {
  test("CRUD, ejecución manual y por tick, historial, persistencia y eventos en vivo", async () => {
    const dirs = tempHome();
    const dbPath = join(mkdtempSync(join(tmpdir(), "potion-rt-db-")), "hub.db");
    const t = await startTestHub({ reuse: { dbPath, dirs }, maxConcurrentSessions: 4 });
    current = t;

    const events: { type: string; payload: unknown }[] = [];
    t.client.onAny((m) => events.push({ type: m.type, payload: m.payload }));

    // Persona desconocida da not_found.
    expect(
      await rejectionOf(
        t.client.request("routine.save", {
          routine: { name: "X", personaId: "nadie", prompt: "hola", schedule: { kind: "interval", everyMinutes: 15 }, enabled: true },
        }),
      ),
    ).toMatchObject({ code: "not_found" });

    // Crear rutina.
    const created = (await t.client.request("routine.save", {
      routine: {
        name: "Chequeo de tablero",
        personaId: "kai",
        projectDir: t.projectDir,
        prompt: "Revisa las tarjetas.",
        schedule: { kind: "interval", everyMinutes: 15 },
        enabled: true,
      },
    })) as { id: string; name: string; nextRunAt: number | null; lastStatus: string | null };
    expect(created.name).toBe("Chequeo de tablero");
    expect(created.nextRunAt).toBeGreaterThan(Date.now() - 1000);
    expect(created.lastStatus).toBeNull();
    expect(events.some((e) => e.type === "routine.changed")).toBe(true);

    // Actualizar rutina.
    const updated = (await t.client.request("routine.save", {
      routine: {
        id: created.id,
        name: "Chequeo diario",
        personaId: "kai",
        projectDir: t.projectDir,
        prompt: "Revisa las tarjetas bloqueadas.",
        schedule: { kind: "interval", everyMinutes: 10 },
        enabled: true,
      },
    })) as { id: string; name: string };
    expect(updated.id).toBe(created.id);
    expect(updated.name).toBe("Chequeo diario");

    // Listar todas y filtrar por persona.
    expect(((await t.client.request("routines.list", {})) as unknown[]).length).toBe(1);
    expect(await t.client.request("routines.list", { personaId: "otro" })).toEqual([]);

    // Lanzar a mano -> arranca sesión y al acabar el turno guarda resumen y lastStatus=success.
    const run = (await t.client.request("routine.run", { routineId: created.id })) as { id: string; sessionId: string; status: string; trigger: string };
    expect(run.status).toBe("running");
    expect(run.trigger).toBe("manual");
    expect(run.sessionId).toBeTruthy();

    t.runtime.last.reply("Todo en orden, 0 bloqueadas.");
    await Bun.sleep(15);

    const runs = (await t.client.request("routine.runs", { routineId: created.id })) as { id: string; status: string; summary: string }[];
    expect(runs[0]).toMatchObject({ id: run.id, status: "success", summary: "Todo en orden, 0 bloqueadas." });

    // tick() lanza rutinas vencidas y no solapa si ya hay una en marcha.
    await t.client.request("routine.save", {
      routine: {
        id: created.id,
        name: "Chequeo diario",
        personaId: "kai",
        projectDir: t.projectDir,
        prompt: "Vencida.",
        schedule: { kind: "interval", everyMinutes: 1 },
        enabled: true,
      },
    });
    // Forzamos nextRunAt vencido en SQLite para probar tick() sin esperar 60s.
    const [cur1] = (await t.client.request("routines.list", {})) as Routine[];
    t.hub.routines["d"].store.save({ ...cur1!, nextRunAt: Date.now() - 1_000 });
    const fired = await t.hub.routines.tick();
    expect(fired.length).toBe(1);
    expect(fired[0]!.trigger).toBe("schedule");
    // Un segundo tick mientras corre la primera no duplica.
    const [cur2] = (await t.client.request("routines.list", {})) as Routine[];
    t.hub.routines["d"].store.save({ ...cur2!, nextRunAt: Date.now() - 1_000 });
    expect(await t.hub.routines.tick()).toEqual([]);

    t.runtime.last.reply("OK");
    await Bun.sleep(15);

    // Persistencia tras reiniciar el hub sobre el mismo SQLite.
    t.client.close();
    await t.hub.close();
    const t2 = await startTestHub({ reuse: { dbPath, dirs }, maxConcurrentSessions: 4 });
    current = t2;
    const persisted = (await t2.client.request("routines.list", {})) as { id: string; lastStatus: string }[];
    expect(persisted).toHaveLength(1);
    expect(persisted[0]!.lastStatus).toBe("success");
    expect(((await t2.client.request("routine.runs", { routineId: created.id })) as unknown[]).length).toBe(2);

    // Borrar rutina emite routine.deleted y limpia historial.
    const delEvents: unknown[] = [];
    t2.client.onAny((m) => { if (m.type === "routine.deleted") delEvents.push(m.payload); });
    await t2.client.request("routine.delete", { routineId: created.id });
    expect(delEvents).toEqual([{ routineId: created.id }]);
    expect(await t2.client.request("routines.list", {})).toEqual([]);
  });

  test("si falla al arrancar la sesión (p. ej. poca RAM), la corrida queda en error", async () => {
    const t = await startTestHub({ freeMemoryMb: 100 });
    current = t;
    const rt = (await t.client.request("routine.save", {
      routine: { name: "R", personaId: "kai", prompt: "hola", schedule: { kind: "interval", everyMinutes: 5 }, enabled: true },
    })) as { id: string };
    const run = (await t.client.request("routine.run", { routineId: rt.id })) as { status: string; error: string };
    expect(run.status).toBe("error");
    expect(run.error).toBeTruthy();
  });

  test("el coordinador gestiona rutinas con sus herramientas MCP", async () => {
    const t = await startTestHub({ maxConcurrentSessions: 4 });
    current = t;
    mkdirSync(join(t.personasDir, "ada"), { recursive: true });
    writeFileSync(join(t.personasDir, "ada", "persona.yaml"), "id: ada\nname: Ada\nrole: coordinador\nmodel: haiku\n");

    await t.client.request("session.start", { personaId: "ada", projectDir: t.projectDir });
    const ada = t.runtime.last;
    const saved = await callTool(ada, "routine_save", {
      routine: { name: "Resumen", personaId: "kai", prompt: "Resume PRs.", schedule: { kind: "daily", hour: 8, minute: 0 }, enabled: true },
    });
    expect(saved.isError).toBeUndefined();
    const id = saved.json.id as string;

    const listed = await callTool(ada, "routines_list", {});
    expect(listed.json.map((r: { id: string }) => r.id)).toEqual([id]);

    const ran = await callTool(ada, "routine_run", { routineId: id });
    expect(ran.json.status).toBe("running");

    const del = await callTool(ada, "routine_delete", { routineId: id });
    expect(del.isError).toBeUndefined();
    expect((await callTool(ada, "routines_list", {})).json).toEqual([]);
  });
});
