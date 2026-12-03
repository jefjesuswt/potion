import { describe, expect, test } from "bun:test";
import { createHubBus } from "../src/hub-events.ts";
import type { AgentSession } from "../src/runtime/agent-runtime.ts";
import { CapacityGuard } from "../src/sessions/capacity-guard.ts";
import { LiveSession } from "../src/sessions/live-session.ts";
import { LiveSessions } from "../src/sessions/live-sessions.ts";
import { QueueDrainer } from "../src/sessions/queue-drainer.ts";
import { SessionScheduler } from "../src/sessions/session-scheduler.ts";
import type { SessionRecord } from "../src/store/session-repository.ts";

const agent = { send() {}, async interrupt() {}, stop() {} } as AgentSession;

function record(id: string, state: SessionRecord["state"], updatedAt: number, runtime = "claude"): SessionRecord {
  return { id, state, updatedAt, runtime, title: id, nodeId: null } as unknown as SessionRecord;
}

function setup(limits: Record<string, number>) {
  const records = new Map<string, SessionRecord>();
  const live = new LiveSessions({ get: (id) => records.get(id) ?? null });
  const scheduler = new SessionScheduler(new CapacityGuard(limits, 0, () => null), createHubBus());
  const started: string[] = [];
  const paused: string[] = [];
  const drainer = new QueueDrainer({
    live,
    scheduler,
    sessions: { get: (id) => records.get(id) ?? null },
    pause: (id) => {
      paused.push(id);
      live.delete(id);
    },
    startQueued: (r) => {
      started.push(r.id);
      live.set(r.id, new LiveSession(agent, r.runtime));
    },
  });
  const addLive = (r: SessionRecord) => {
    records.set(r.id, r);
    live.set(r.id, new LiveSession(agent, r.runtime));
  };
  return { records, live, scheduler, drainer, started, paused, addLive };
}

describe("LiveSessions", () => {
  test("cuenta por runtime y da la sesión idle más antigua, sin las de otro nodo", () => {
    const { live, addLive, records } = setup({ claude: 5 });
    addLive(record("a", "idle", 30));
    addLive(record("b", "idle", 10));
    addLive(record("c", "running", 1));
    addLive(record("o", "idle", 20, "opencode"));
    addLive({ ...record("n", "idle", 0), nodeId: "remoto" } as SessionRecord);
    expect(live.countFor("claude")).toBe(4);
    expect(live.countFor("opencode")).toBe(1);
    expect(live.oldestIdle("claude")?.id).toBe("b");
    expect(live.oldestIdle("opencode")?.id).toBe("o");
    records.get("b")!.state = "running";
    expect(live.oldestIdle()?.id).toBe("o");
  });
});

describe("QueueDrainer", () => {
  test("sin hueco, admit pausa la sesión idle más antigua de ese runtime", () => {
    const { drainer, addLive, paused } = setup({ claude: 2 });
    addLive(record("nueva-idle", "idle", 50));
    addLive(record("vieja-idle", "idle", 10));
    expect(drainer.admit("claude").ok).toBe(true);
    expect(paused).toEqual(["vieja-idle"]);
  });

  test("sin sesiones en reposo, no pausa nada y la admisión dice si se puede encolar", () => {
    const { drainer, addLive, paused } = setup({ claude: 1 });
    addLive(record("ocupada", "running", 10));
    const a = drainer.admit("claude");
    expect(a.ok).toBe(false);
    expect(!a.ok && a.queueable).toBe(true);
    expect(paused).toEqual([]);
  });

  test("drain arranca las encoladas con hueco y pausa una idle del runtime que espera", () => {
    const { drainer, scheduler, records, addLive, started, paused } = setup({ claude: 1, opencode: 1 });
    addLive(record("idle", "idle", 10));
    records.set("q1", record("q1", "queued", 0));
    records.set("q2", record("q2", "queued", 0, "opencode"));
    records.set("ya-no", record("ya-no", "stopped", 0));
    scheduler.enqueue({ sessionId: "ya-no", runtime: "claude" }, "ya-no", "");
    scheduler.enqueue({ sessionId: "q1", runtime: "claude" }, "q1", "");
    scheduler.enqueue({ sessionId: "q2", runtime: "opencode" }, "q2", "");
    drainer.drain();
    expect(started.sort()).toEqual(["q1", "q2"]);
    expect(paused).toEqual(["idle"]);
  });

  test("requireSlot lanza si no hay hueco ni sesión que pausar", () => {
    const { drainer, addLive } = setup({ claude: 1 });
    addLive(record("ocupada", "running", 10));
    expect(() => drainer.requireSlot("claude")).toThrow(/already active/);
  });
});
