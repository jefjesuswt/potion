// Terminal (terminal-y-tareas.md): una bash real del hub de prueba, sin los
// ficheros de arranque del usuario, y los comandos en segundo plano. Estos solo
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

type Command = { sessionId: string; commandId: string; description: string; status: string; startedAt: number; endedAt: number | null };

export interface TerminalHub {
  /** Corta la conexión y rechaza las nuevas hasta `down(false)`. */
  down(v: boolean): void;
  /** null: la sesión terminó; "error": el hub contesta con error. */
  setOutput(text: string | null | "error"): void;
  /** Cambia la lista sin avisar, como lo que pasa con la app desconectada. */
  setCommands(update: (commands: Command[]) => Command[]): void;
  change(command: Partial<Command> & { commandId: string }): void;
  /** Tipos de petición que llegaron, en orden, con su payload. */
  asked: Array<{ type: string; payload: Record<string, unknown> }>;
}

/** El WebSocket pasa al hub real salvo los comandos. `s-panel-empty` no tiene ninguno. */
export async function routeTerminal(page: Page): Promise<TerminalHub> {
  const min = 60_000;
  const now = Date.now();
  const command = (commandId: string, description: string, status: string, start: number, end: number | null): Command => ({
    sessionId: "s-panel", commandId, description, status, startedAt: now - start * min, endedAt: end === null ? null : now - end * min,
  });
  let commands = [command("t1", "bun run dev", "running", 4, null), command("t2", "bun test --watch=false", "failed", 13, 12), command("t3", "tail -f hub.log", "stopped", 40, 31)];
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
      if (m.type === "commands.list") return ack(commands);
      if (m.type === "command.output" && output === "error") return ws.send(JSON.stringify({ type: "error", payload: { replyTo: m.id, code: "internal", message: "boom" } }));
      if (m.type === "command.output") return ack(m.payload.commandId === "t3" || output === null ? null : { output, truncated: m.payload.commandId === "t2" });
      if (m.type === "command.stop") {
        change({ commandId: String(m.payload.commandId), status: "stopped", endedAt: Date.now() });
        return ack(commands.find((c) => c.commandId === m.payload.commandId));
      }
      hub.send(raw);
    });
  });
  const change: TerminalHub["change"] = (patch) => {
    commands = commands.map((c) => (c.commandId === patch.commandId ? { ...c, ...patch } : c));
    live?.send(JSON.stringify({ type: "command.changed", payload: commands.find((c) => c.commandId === patch.commandId) }));
  };
  return {
    down(v) {
      isDown = v;
      if (v) void live?.close({ code: 1001, reason: "hub restarting" });
    },
    setOutput: (t) => void (output = t),
    setCommands: (update) => void (commands = update(commands)),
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
