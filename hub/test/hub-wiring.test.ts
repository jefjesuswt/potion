import { describe, expect, test } from "bun:test";
import { closeHub, shutdownTrigger } from "../src/hub-lifecycle.ts";
import { withRemotePermissions } from "../src/nodes/remote-permissions.ts";
import type { PermissionRequest, Routine } from "../src/protocol/index.ts";
import { routinePermissionPolicy } from "../src/routines/routine-permission-policy.ts";
import type { PermissionAsk } from "../src/runtime/agent-runtime.ts";

const ask = (toolName: string): PermissionAsk => ({ requestId: "r", toolName, input: {}, canRemember: false });

describe("piezas sacadas de createHub", () => {
  test("closeHub cierra en orden: nodos, rutinas, sesiones, procesos, servidor y base", async () => {
    const order: string[] = [];
    const mark = (name: string) => () => void order.push(name);
    await closeHub({
      archiveSweep: { stop: mark("archiveSweep") },
      nodeLink: { stop: mark("nodeLink") },
      nodeChannel: { close: mark("nodeChannel") },
      routines: { stop: mark("routines") },
      sessions: { stopAll: mark("sessions") },
      terminals: { closeAll: mark("terminals") },
      browsers: { closeAll: mark("browsers") },
      server: { stop: async () => void order.push("server") },
      db: { close: mark("db") },
    });
    expect(order).toEqual(["archiveSweep", "nodeLink", "nodeChannel", "routines", "sessions", "terminals", "browsers", "server", "db"]);
  });

  test("shutdownTrigger apaga una sola vez y después del ack", async () => {
    let calls = 0;
    const request = shutdownTrigger(() => calls++);
    request();
    request();
    expect(calls).toBe(0);
    await Bun.sleep(40);
    expect(calls).toBe(1);
  });

  test("la política de rutinas solo decide en sesiones de una rutina", () => {
    const routine = { name: "Nightly", access: { edits: false, web: false, commands: [] } } as unknown as Routine;
    const policy = routinePermissionPolicy({ routineForSession: (id) => (id === "rutina" ? routine : null) });
    expect(policy("otra", ask("Edit"))).toBeNull();
    expect(policy("rutina", ask("Read"))).toEqual({ behavior: "allow" });
    expect(policy("rutina", ask("Edit"))?.behavior).toBe("deny");
  });

  test("withRemotePermissions suma los de los nodos solo si los hay", () => {
    const local = { list: () => [{ requestId: "l" } as PermissionRequest] };
    expect(withRemotePermissions(local)).toBe(local);
    const merged = withRemotePermissions(local, { list: () => [{ requestId: "n" } as PermissionRequest] });
    expect(merged.list().map((p) => p.requestId)).toEqual(["l", "n"]);
  });
});
