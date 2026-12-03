import { describe, expect, test } from "bun:test";
import { createHubBus } from "../src/hub-events.ts";
import type { Routine, RoutineRun } from "../src/protocol/index.ts";
import { RoutineRunTracker } from "../src/routines/routine-run-tracker.ts";
import { RoutineScheduler } from "../src/routines/routine-scheduler.ts";
import { openDatabase } from "../src/store/database.ts";
import { RoutineRepository } from "../src/store/routine-repository.ts";

const NOW = 1_000_000_000;

function routine(id: string, over: Partial<Routine> = {}): Routine {
  return {
    id, name: id, personaId: "p", projectDir: null, prompt: "hola", schedule: { kind: "interval", everyMinutes: 60 }, enabled: true,
    lastRunAt: null, nextRunAt: NOW - 1_000, lastStatus: null, timezone: null, access: { edits: false, web: false, commands: [] },
    missedRuns: "run_once", notify: "on_failure", recent: [], failureStreak: 0, lastSummary: null, lastDurationMs: null,
    createdAt: 0, updatedAt: 0, ...over,
  };
}

function setup(active: string[] = []) {
  const store = new RoutineRepository(openDatabase(":memory:"));
  const ran: string[] = [];
  const published: string[] = [];
  let n = 0;
  const scheduler = new RoutineScheduler({
    store,
    now: () => NOW,
    newId: () => `run-${++n}`,
    activeRoutineIds: () => new Set(active),
    run: async (id) => {
      ran.push(id);
      return { id: `run-${id}` } as RoutineRun;
    },
    publish: (r) => (published.push(r.id), r),
  });
  return { store, scheduler, ran, published };
}

describe("RoutineScheduler", () => {
  test("lanza las vencidas y habilitadas, sin solapar las que ya corren", async () => {
    const { store, scheduler, ran } = setup(["corriendo"]);
    store.save(routine("vencida"));
    store.save(routine("futura", { nextRunAt: NOW + 60_000 }));
    store.save(routine("pausada", { enabled: false }));
    store.save(routine("corriendo"));
    await scheduler.tick();
    expect(ran).toEqual(["vencida"]);
  });

  test("con «skip», una vencida hace rato se anota como perdida y pasa a la siguiente fecha", async () => {
    const { store, scheduler, ran, published } = setup();
    store.save(routine("vieja", { missedRuns: "skip", nextRunAt: NOW - 10 * 60_000 }));
    const [run] = await scheduler.tick();
    expect(ran).toEqual([]);
    expect(run!.status).toBe("missed");
    expect(store.listRuns("vieja")[0]!.status).toBe("missed");
    expect(store.get("vieja")!.nextRunAt).toBe(NOW + 60 * 60_000);
    expect(published).toEqual(["vieja"]);
  });
});

describe("RoutineRunTracker", () => {
  test("al cerrarse el turno guarda el resultado y avisa si falló", () => {
    const store = new RoutineRepository(openDatabase(":memory:"));
    const bus = createHubBus();
    const notices: string[] = [];
    bus.on("notice", (n) => void notices.push(n.message));
    const tracker = new RoutineRunTracker({ store, bus, now: () => NOW, publish: (r) => r });
    store.save(routine("r1"));
    store.saveRun({ id: "run1", routineId: "r1", sessionId: "s1", trigger: "manual", status: "running", startedAt: 0, endedAt: null, summary: null, error: null });
    tracker.start();
    tracker.track("s1", "r1", "run1");
    expect(tracker.activeRoutineIds()).toEqual(new Set(["r1"]));
    bus.emit("session.turn_ended", { sessionId: "otra", outcome: "success", lastText: "" });
    bus.emit("session.turn_ended", { sessionId: "s1", outcome: "error", lastText: "se rompió\nmás" });
    expect(store.getRun("run1")).toMatchObject({ status: "error", endedAt: NOW, summary: "se rompió\nmás" });
    expect(store.get("r1")!.lastStatus).toBe("error");
    expect(notices).toEqual(["Routine «r1» failed: se rompió"]);
    expect(tracker.routineIdFor("s1")).toBeUndefined();
    tracker.stop();
  });

  test("notify respeta never y on_failure", () => {
    const bus = createHubBus();
    const notices: string[] = [];
    bus.on("notice", (n) => void notices.push(n.message));
    const tracker = new RoutineRunTracker({ store: new RoutineRepository(openDatabase(":memory:")), bus, now: () => NOW, publish: (r) => r });
    tracker.notify(routine("a", { notify: "on_failure" }), "success", "ok");
    tracker.notify(routine("b", { notify: "never" }), "error", "mal");
    tracker.notify(routine("c", { notify: "always" }), "success", "");
    expect(notices).toEqual(["Routine «c» finished"]);
  });
});
