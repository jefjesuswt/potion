import { describe, expect, test } from "bun:test";
import { EventBus } from "../src/shared/event-bus.ts";
import type { HubEvents } from "../src/hub-events.ts";
import { Routine, type RoutineRun } from "../src/protocol/index.ts";
import { commandAllowed, routineAnswer } from "../src/routines/routine-access.ts";
import { computeNextRun, validateSchedule } from "../src/routines/routine-schedule.ts";
import { withStats } from "../src/routines/routine-stats.ts";
import { RoutineService } from "../src/routines/routine-service.ts";
import { PermissionBroker } from "../src/permissions/permission-broker.ts";
import { rejectionOf } from "./fakes/rejection.ts";

const ACCESS = { edits: false, web: false, commands: ["git status", "bun test"] };

describe("horarios: cron, zona horaria y una sola vez", () => {
  test("cron de días laborables a las 9:00 en Caracas cae a las 13:00 UTC y salta el fin de semana", () => {
    const friday = Date.UTC(2026, 11, 4, 14, 0); // viernes 4 dic, 10:00 en Caracas: ya pasó la de hoy
    const next = computeNextRun({ kind: "cron", expr: "0 9 * * 1-5" }, friday, "America/Caracas")!;
    expect(new Date(next).toISOString()).toBe("2026-12-07T13:00:00.000Z"); // lunes
  });

  test("diaria con zona horaria usa esa zona, no la del hub", () => {
    const base = Date.UTC(2026, 11, 1, 12, 0);
    const next = computeNextRun({ kind: "daily", hour: 9, minute: 30 }, base, "Asia/Tokyo")!;
    expect(new Date(next).toISOString()).toBe("2026-12-02T00:30:00.000Z"); // 9:30 en Tokio
  });

  test("una sola vez: la fecha si es futura, nada si ya pasó", () => {
    expect(computeNextRun({ kind: "once", at: 2_000 }, 1_000)).toBe(2_000);
    expect(computeNextRun({ kind: "once", at: 2_000 }, 3_000)).toBeNull();
  });

  test("cron o zona inválidos dan un error que se entiende", () => {
    expect(() => validateSchedule({ kind: "cron", expr: "0 9 * *" })).toThrow(/5 fields/);
    expect(() => validateSchedule({ kind: "cron", expr: "0 25 * * *" })).toThrow(/Invalid cron/);
    expect(() => validateSchedule({ kind: "daily", hour: 9, minute: 0 }, "Mars/Olympus")).toThrow(/Unknown time zone/);
    expect(() => validateSchedule({ kind: "cron", expr: "*/15 9-17 * * 1-5" }, "Europe/Madrid")).not.toThrow();
  });
});

describe("qué puede hacer una corrida sin nadie delante", () => {
  test("comandos: la orden exacta o con argumentos, nunca encadenada ni con redirecciones", () => {
    expect(commandAllowed("git status", ACCESS.commands)).toBe(true);
    expect(commandAllowed("git status --short", ACCESS.commands)).toBe(true);
    expect(commandAllowed("git statusx", ACCESS.commands)).toBe(false);
    expect(commandAllowed("git push", ACCESS.commands)).toBe(false);
    expect(commandAllowed("git status && rm -rf /", ACCESS.commands)).toBe(false);
    expect(commandAllowed("git status\nrm -rf /", ACCESS.commands)).toBe(false);
    expect(commandAllowed("git status; curl x", ACCESS.commands)).toBe(false);
    expect(commandAllowed("bun test > out.txt", ACCESS.commands)).toBe(false);
    expect(commandAllowed("bun test $(whoami)", ACCESS.commands)).toBe(false);
  });

  test("leer siempre; editar y web según la rutina; lo demás se rechaza con el motivo", () => {
    const ask = (toolName: string, input: Record<string, unknown> = {}) => ({ requestId: "r", toolName, input, canRemember: false });
    expect(routineAnswer("Deps", ACCESS, ask("Read", { file_path: "a" })).behavior).toBe("allow");
    expect(routineAnswer("Deps", ACCESS, ask("Edit")).behavior).toBe("deny");
    expect(routineAnswer("Deps", { ...ACCESS, edits: true }, ask("Edit")).behavior).toBe("allow");
    expect(routineAnswer("Deps", ACCESS, ask("WebFetch")).behavior).toBe("deny");
    expect(routineAnswer("Deps", ACCESS, ask("Bash", { command: "bun test --watch" })).behavior).toBe("allow");
    const denied = routineAnswer("Deps", ACCESS, ask("Bash", { command: "git push" }));
    expect(denied).toMatchObject({ behavior: "deny" });
    expect(denied.behavior === "deny" && denied.message).toContain("git status, bun test");
    expect(routineAnswer("Deps", ACCESS, ask("mcp__x__delete")).behavior).toBe("deny");
  });

  test("el broker responde solo cuando hay política, lo deja registrado y no pregunta a nadie", async () => {
    const bus = new EventBus<HubEvents>();
    const resolved: string[] = [];
    const repo = { insert: () => {}, resolve: (id: string, d: string) => resolved.push(`${id}:${d}`) };
    const broker = new PermissionBroker(repo as never, bus);
    const asked: string[] = [];
    bus.on("permission.requested", (r) => asked.push(r.requestId));
    broker.setAutoAnswer((sid, ask) => (sid === "routine-s" ? routineAnswer("Deps", ACCESS, ask) : null));
    const signal = new AbortController().signal;
    const a = await broker.request("routine-s", "kai", { requestId: "p1", toolName: "Bash", input: { command: "git push" }, canRemember: false }, signal);
    expect(a.behavior).toBe("deny");
    expect(resolved).toEqual(["p1:deny"]);
    expect(asked).toEqual([]);
    void broker.request("other-s", "kai", { requestId: "p2", toolName: "Bash", input: { command: "ls" }, canRemember: false }, signal);
    expect(asked).toEqual(["p2"]);
  });
});

describe("estadísticas, ejecuciones perdidas y avisos", () => {
  const run = (status: RoutineRun["status"], i: number, summary: string | null = null): RoutineRun => ({
    id: `r${i}`, routineId: "rt", sessionId: null, trigger: "schedule", status, startedAt: 1_000 * i, endedAt: 1_000 * i + 500, summary, error: null,
  });

  test("las rutinas guardadas antes reciben los campos nuevos por defecto", () => {
    const old = Routine.parse({
      id: "rt", name: "Old", personaId: "kai", projectDir: null, prompt: "p", schedule: { kind: "daily", hour: 9, minute: 0 },
      enabled: true, lastRunAt: null, nextRunAt: null, lastStatus: null, createdAt: 1, updatedAt: 1,
    });
    expect(old).toMatchObject({ timezone: null, access: { edits: false, web: false, commands: [] }, missedRuns: "run_once", notify: "on_failure", recent: [] });
  });

  test("withStats: últimos estados, errores seguidos y resumen y duración de la última terminada", () => {
    const base = Routine.parse({
      id: "rt", name: "R", personaId: "kai", projectDir: null, prompt: "p", schedule: { kind: "daily", hour: 9, minute: 0 },
      enabled: true, lastRunAt: null, nextRunAt: null, lastStatus: null, createdAt: 1, updatedAt: 1,
    });
    const s = withStats(base, [run("running", 5), run("error", 4, "boom"), run("error", 3), run("success", 2, "ok"), run("missed", 1)]);
    expect(s.recent).toEqual(["running", "error", "error", "success", "missed"]);
    expect(s.failureStreak).toBe(2);
    expect(s.lastSummary).toBe("boom");
    expect(s.lastDurationMs).toBe(500);
  });

  test("«skip»: una corrida vencida hace rato se anota como perdida y no arranca sesión; «run_once» sí corre", async () => {
    const routines = new Map<string, Routine>();
    const runs: RoutineRun[] = [];
    const store = {
      list: () => [...routines.values()],
      get: (id: string) => routines.get(id) ?? null,
      save: (r: Routine) => void routines.set(r.id, r),
      delete: () => true,
      saveRun: (r: RoutineRun) => void runs.push(r),
      getRun: (id: string) => runs.find((r) => r.id === id) ?? null,
      listRuns: (id: string) => runs.filter((r) => r.routineId === id).reverse(),
    };
    const bus = new EventBus<HubEvents>();
    const notices: string[] = [];
    bus.on("notice", (n) => notices.push(n.message));
    const started: string[] = [];
    let id = 0;
    const now = 10 * 3_600_000;
    const svc = new RoutineService({
      store: store as never, personas: { exists: () => true }, bus, now: () => now, newId: () => `id${++id}`,
      sessions: { start: (i) => { started.push(i.personaId); return { id: `s${started.length}` } as never; } },
    });
    const draft = (name: string, missedRuns: "skip" | "run_once") =>
      svc.save({ name, personaId: "kai", prompt: "p", schedule: { kind: "interval", everyMinutes: 60 }, enabled: true, missedRuns, notify: "always" });
    const skip = draft("Skip", "skip");
    const once = draft("Once", "run_once");
    // Las dos llevaban 2 h vencidas (el hub estaba apagado).
    for (const r of [skip, once]) store.save({ ...store.get(r.id)!, nextRunAt: now - 2 * 3_600_000 });
    const result = await svc.tick();
    expect(result.map((r) => r.status).sort()).toEqual(["missed", "running"]);
    expect(started).toEqual(["kai"]);
    expect(store.get(skip.id)!.nextRunAt).toBe(now + 3_600_000);
    // Al cerrar el turno de la corrida, «always» avisa.
    svc.start();
    bus.emit("session.turn_ended", { sessionId: "s1", outcome: "success", lastText: "2 bumps menores\nnada grave" });
    svc.stop();
    expect(notices).toEqual(["Routine «Once» finished: 2 bumps menores"]);
    expect(svc.list().find((r) => r.id === skip.id)!.recent).toEqual(["missed"]);
  });

  test("guardar con un cron inválido no guarda nada", async () => {
    const svc = new RoutineService({
      store: { get: () => null, save: () => { throw new Error("no debería guardar"); } } as never,
      personas: { exists: () => true }, bus: new EventBus<HubEvents>(), sessions: { start: () => { throw new Error("no"); } },
    });
    expect(await rejectionOf((async () => svc.save({ name: "X", personaId: "kai", prompt: "p", schedule: { kind: "cron", expr: "nope" }, enabled: true }))())).toMatchObject({ code: "invalid" });
  });
});
