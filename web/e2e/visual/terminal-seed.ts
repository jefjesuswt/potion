// Terminal (terminal-y-tareas.md): una bash real del hub de prueba, sin los
// ficheros de arranque del usuario, y las tareas en segundo plano. Estas solo
// nacen de un Claude vivo: se contestan en el WebSocket, como mockLive.
import type { Page, WebSocketRoute } from "@playwright/test";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Variables del hub para que su shell sea siempre la misma, con prompt en color y glifos Nerd Font. */
export function shellEnv(): Record<string, string> {
  const dir = mkdtempSync(join(tmpdir(), "potion-web-shell-"));
  const ps1 = "\\[\\e[34m\\]\uf17c \\[\\e[36m\\]demo-app\\[\\e[0m\\] on \\[\\e[35m\\]\ue0a0 main\\[\\e[0m\\] \\[\\e[32m\\]❯\\[\\e[0m\\] ";
  writeFileSync(join(dir, "rc"), `PS1='${ps1}'\nunset HISTFILE\n`);
  const sh = join(dir, "bash");
  writeFileSync(sh, `#!/bin/sh\nexec /bin/bash --noprofile --rcfile ${join(dir, "rc")} -i\n`);
  chmodSync(sh, 0o755);
  return { SHELL: sh, HOME: dir, NO_COLOR: "" };
}

type Task = { sessionId: string; taskId: string; description: string; status: string; startedAt: number; endedAt: number | null };

export interface TerminalHub {
  /** Corta la conexión y rechaza las nuevas hasta `down(false)`. */
  down(v: boolean): void;
  /** null: la sesión terminó; "error": el hub contesta con error. */
  setOutput(text: string | null | "error"): void;
  /** Cambia la lista sin avisar, como lo que pasa con la app desconectada. */
  setTasks(update: (tasks: Task[]) => Task[]): void;
  change(task: Partial<Task> & { taskId: string }): void;
  /** Tipos de petición que llegaron, en orden, con su payload. */
  asked: Array<{ type: string; payload: Record<string, unknown> }>;
}

/** El WebSocket pasa al hub real salvo las tareas. `s-panel-empty` no tiene ninguna. */
export async function routeTerminal(page: Page): Promise<TerminalHub> {
  const min = 60_000;
  const now = Date.now();
  const task = (taskId: string, description: string, status: string, start: number, end: number | null): Task => ({
    sessionId: "s-panel", taskId, description, status, startedAt: now - start * min, endedAt: end === null ? null : now - end * min,
  });
  let tasks = [task("t1", "bun run dev", "running", 4, null), task("t2", "bun test --watch=false", "failed", 13, 12), task("t3", "tail -f hub.log", "stopped", 40, 31)];
  let output: string | null = "\x1b[32m✓\x1b[0m compiled \x1b[1m312\x1b[0m modules\nlistening on \x1b[4;34mhttp://localhost:3000\x1b[0m\n";
  let isDown = false;
  let live: WebSocketRoute | null = null;
  const asked: TerminalHub["asked"] = [];
  await page.routeWebSocket(/\/ws/, (ws) => {
    if (isDown) return void ws.close({ code: 1001, reason: "hub restarting" });
    live = ws;
    const hub = ws.connectToServer();
    ws.onMessage((raw) => {
      const m = JSON.parse(String(raw)) as { type: string; id: string; payload: Record<string, unknown> };
      asked.push({ type: m.type, payload: m.payload });
      const ack = (result: unknown) => ws.send(JSON.stringify({ type: "ack", payload: { replyTo: m.id, result } }));
      if (m.type === "tasks.list") return ack(tasks);
      if (m.type === "task.output" && output === "error") return ws.send(JSON.stringify({ type: "error", payload: { replyTo: m.id, code: "internal", message: "boom" } }));
      if (m.type === "task.output") return ack(m.payload.taskId === "t3" || output === null ? null : { output, truncated: m.payload.taskId === "t2" });
      if (m.type === "task.stop") {
        change({ taskId: String(m.payload.taskId), status: "stopped", endedAt: Date.now() });
        return ack(tasks.find((t) => t.taskId === m.payload.taskId));
      }
      hub.send(raw);
    });
  });
  const change: TerminalHub["change"] = (patch) => {
    tasks = tasks.map((t) => (t.taskId === patch.taskId ? { ...t, ...patch } : t));
    live?.send(JSON.stringify({ type: "task.changed", payload: tasks.find((t) => t.taskId === patch.taskId) }));
  };
  return {
    down(v) {
      isDown = v;
      if (v) void live?.close({ code: 1001, reason: "hub restarting" });
    },
    setOutput: (t) => void (output = t),
    setTasks: (update) => void (tasks = update(tasks)),
    change,
    asked,
  };
}

/** Teclea en la terminal, como un teclado físico. */
export async function typeLine(page: Page, text: string): Promise<void> {
  await page.getByTestId("shell_terminal").locator(".xterm-screen").click();
  await page.keyboard.type(text);
  await page.keyboard.press("Enter");
}
