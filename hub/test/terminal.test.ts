import { afterEach, describe, expect, test } from "bun:test";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { terminalHandlers } from "../src/api/handlers.ts";
import type { CommandContext } from "../src/api/router.ts";
import { CommandEventMapper } from "../src/runtime/claude/command-event-mapper.ts";
import type { PtyOptions, PtySpawn } from "../src/terminal/pty.ts";
import { userShell } from "../src/terminal/pty.ts";
import type { TerminalService } from "../src/terminal/terminal-service.ts";
import { startTestHub } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
const open: TestHub[] = [];
const start = async (opts?: Parameters<typeof startTestHub>[0]) => {
  const t = await startTestHub(opts);
  open.push(t);
  return t;
};
afterEach(async () => {
  for (const t of open.splice(0)) {
    t.client.close();
    await t.hub.close();
  }
});

/** Shell falsa: guarda lo que recibe y deja emitir salida o terminar desde el test. */
function fakePty() {
  const shells: { opts: PtyOptions; written: string[]; size: [number, number]; killed: boolean }[] = [];
  const spawn: PtySpawn = (opts) => {
    const s = { opts, written: [] as string[], size: [opts.cols, opts.rows] as [number, number], killed: false };
    shells.push(s);
    return { shell: "fake-sh", pty: { write: (d) => void s.written.push(d), resize: (c, r) => void (s.size = [c, r]), kill: () => void (s.killed = true) } };
  };
  return { spawn, shells };
}

describe("terminal", () => {
  test("una shell real: lo que se escribe se ejecuta y su salida llega por terminal.output", async () => {
    const t = await start();
    const info = (await t.client.request("terminal.open", { cols: 80, rows: 24 })) as { terminalId: string; shell: string };
    expect(info.shell).toBe(userShell()[0]!);
    let out = "";
    const off = t.client.onAny((m) => {
      if (m.type === "terminal.output" && (m.payload as { terminalId: string }).terminalId === info.terminalId) out += (m.payload as { data: string }).data;
    });
    // El eco de la línea trae "40+2", no "42": solo la shell que la ejecutó escribe 42.
    const cmd = process.platform === "win32" ? "echo (40+2)" : "echo $((40+2))";
    await t.client.request("terminal.input", { terminalId: info.terminalId, data: `${cmd}\r` });
    const deadline = Date.now() + 15_000;
    while (!/(^|[^+\d])42/m.test(out.replaceAll(cmd, "")) && Date.now() < deadline) await Bun.sleep(100);
    off();
    expect(out.replaceAll(cmd, "")).toMatch(/(^|[^+\d])42/m);
    await t.client.request("terminal.close", { terminalId: info.terminalId });
    await t.client.waitFor("terminal.exit", (p) => p.terminalId === info.terminalId);
  }, 30_000);

  test("sin hello no hay terminal", async () => {
    const t = await start({ authenticate: false });
    expect(await rejectionOf(t.client.request("terminal.open", { cols: 80, rows: 24 }))).toMatchObject({ code: "unauthorized" });
  });

  test("un agente (herramientas del hub) no puede abrir una shell", () => {
    const agent: CommandContext = { actor: { kind: "session", sessionId: "s1", personaId: "kai" } };
    const handlers = terminalHandlers({} as TerminalService);
    expect(() => handlers["terminal.open"]!({ cols: 80, rows: 24 }, agent)).toThrow(/Only the app/);
  });

  test("reengancharse devuelve la misma shell con lo último que escribió, redimensionada", async () => {
    const pty = fakePty();
    const t = await start({ ptySpawn: pty.spawn });
    const first = (await t.client.request("terminal.open", { cols: 80, rows: 24 })) as { terminalId: string; backlog: string };
    expect(first.backlog).toBe("");
    pty.shells[0]!.opts.onData("\x1b[31mhola\x1b[0m\r\n$ ");
    await t.client.waitFor("terminal.output", (p) => p.data.includes("hola"));
    const again = (await t.client.request("terminal.open", { terminalId: first.terminalId, cols: 120, rows: 40 })) as { terminalId: string; backlog: string };
    expect(again).toMatchObject({ terminalId: first.terminalId, backlog: "\x1b[31mhola\x1b[0m\r\n$ " });
    expect(pty.shells).toHaveLength(1);
    expect(pty.shells[0]!.size).toEqual([120, 40]);
    await t.client.request("terminal.input", { terminalId: first.terminalId, data: "\x03" });
    expect(pty.shells[0]!.written).toEqual(["\x03"]);
  });

  test("si la shell termina sola se avisa y el id deja de valer", async () => {
    const pty = fakePty();
    const t = await start({ ptySpawn: pty.spawn });
    const { terminalId } = (await t.client.request("terminal.open", { cols: 80, rows: 24 })) as { terminalId: string };
    pty.shells[0]!.opts.onExit(0);
    expect(await t.client.waitFor("terminal.exit", (p) => p.terminalId === terminalId)).toEqual({ terminalId, exitCode: 0 });
    expect(await rejectionOf(t.client.request("terminal.input", { terminalId, data: "x" }))).toMatchObject({ code: "not_found" });
  });
});

describe("comandos en segundo plano", () => {
  test("el runtime los informa: salen en commands.list y command.changed, se lee su salida y mueren con la sesión", async () => {
    const t = await start();
    const s = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir, text: "hola" })) as { id: string };
    const cb = t.runtime.last.cb;
    cb.onCommand!({ commandId: "b1", description: "npm run dev", status: "running" }, async () => ({ output: "ready on :3000", truncated: false }));
    expect(await t.client.waitFor("command.changed", (p) => p.commandId === "b1")).toMatchObject({ sessionId: s.id, description: "npm run dev", status: "running", endedAt: null });
    expect(await t.client.request("commands.list")).toMatchObject([{ commandId: "b1", status: "running" }]);
    expect(await t.client.request("command.output", { sessionId: s.id, commandId: "b1" })).toEqual({ output: "ready on :3000", truncated: false });

    cb.onExit();
    const ended = await t.client.waitFor("command.changed", (p) => p.commandId === "b1" && p.status === "stopped");
    expect(ended.endedAt).toBeNumber();
    expect(await t.client.request("command.output", { sessionId: s.id, commandId: "b1" })).toBeNull();
  });

  test("del SDK solo cuentan los comandos de shell que quedan en segundo plano", () => {
    const m = new CommandEventMapper();
    const sys = (x: object) => ({ type: "system", uuid: "u", session_id: "s", ...x }) as unknown as SDKMessage;
    expect(m.map(sys({ subtype: "task_started", task_id: "a", task_type: "local_agent", description: "subagente", is_backgrounded: true }))).toBeNull();
    expect(m.map(sys({ subtype: "task_started", task_id: "f", task_type: "local_bash", description: "bun test", is_backgrounded: false }))).toBeNull();
    expect(m.map(sys({ subtype: "task_started", task_id: "b", task_type: "local_bash", description: "bun dev", is_backgrounded: true }))).toEqual({ commandId: "b", description: "bun dev", status: "running" });
    // Uno en primer plano que se manda al fondo (Ctrl+B) entra con su descripción.
    expect(m.map(sys({ subtype: "task_updated", task_id: "f", patch: { is_backgrounded: true } }))).toEqual({ commandId: "f", description: "bun test", status: "running" });
    expect(m.map(sys({ subtype: "task_updated", task_id: "b", patch: { status: "killed" } }))).toEqual({ commandId: "b", status: "stopped" });
    expect(m.map(sys({ subtype: "task_notification", task_id: "f", status: "completed", output_file: "", summary: "" }))).toEqual({ commandId: "f", status: "completed" });
    expect(m.map(sys({ subtype: "task_notification", task_id: "a", status: "completed", output_file: "", summary: "" }))).toBeNull();
  });

  test("command.stop detiene el comando, emite command.changed, es idempotente y solo lo llama la app", async () => {
    const t = await start();
    const s = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir, text: "hola" })) as { id: string };
    const cb = t.runtime.last.cb;
    let stoppedCalls = 0;
    cb.onCommand!(
      { commandId: "b2", description: "sleep 60", status: "running" },
      async () => ({ output: "", truncated: false }),
      async () => { stoppedCalls++; },
    );
    await t.client.waitFor("command.changed", (p) => p.commandId === "b2");

    const stopped = (await t.client.request("command.stop", { sessionId: s.id, commandId: "b2" })) as { status: string; endedAt: number | null };
    expect(stoppedCalls).toBe(1);
    expect(stopped.status).toBe("stopped");
    expect(stopped.endedAt).toBeNumber();
    expect(await t.client.waitFor("command.changed", (p) => p.commandId === "b2" && p.status === "stopped")).toMatchObject({ status: "stopped" });

    // Idempotente si ya está detenida.
    await t.client.request("command.stop", { sessionId: s.id, commandId: "b2" });
    expect(stoppedCalls).toBe(1);

    // Comando inexistente -> not_found.
    expect(await rejectionOf(t.client.request("command.stop", { sessionId: s.id, commandId: "no" }))).toMatchObject({ code: "not_found" });

    // Un agente no puede llamar a command.stop.
    const { commandHandlers } = await import("../src/api/handlers.ts");
    const agent: CommandContext = { actor: { kind: "session", sessionId: s.id, personaId: "kai" } };
    expect(() => commandHandlers({} as never)["command.stop"]!({ sessionId: s.id, commandId: "b2" }, agent)).toThrow(/Only the app/);
  });
});
