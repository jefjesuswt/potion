import { z } from "zod";

/** Una shell del equipo del hub abierta desde la app (docs/decisions/0032). */
export const TerminalInfo = z.object({
  terminalId: z.string(),
  /** Programa de la shell (p. ej. `/usr/bin/zsh` o `pwsh`). */
  shell: z.string(),
  /** Lo último que escribió (hasta ~64 KB), para repintar al volver a abrirla. */
  backlog: z.string(),
});
export type TerminalInfo = z.infer<typeof TerminalInfo>;

const TerminalSize = { cols: z.number().int().min(2).max(1000), rows: z.number().int().min(2).max(1000) };

export const TerminalMessages = {
  /** Abre una shell nueva, o se reengancha a `terminalId` si sigue viva (y la redimensiona). */
  "terminal.open": z.object({ terminalId: z.string().optional(), ...TerminalSize }),
  /** Teclas o texto hacia la shell, tal cual (secuencias de escape incluidas). */
  "terminal.input": z.object({ terminalId: z.string(), data: z.string() }),
  "terminal.resize": z.object({ terminalId: z.string(), ...TerminalSize }),
  "terminal.close": z.object({ terminalId: z.string() }),
} as const;

export const TaskStatus = z.enum(["running", "completed", "failed", "stopped"]);

/** Un comando que el agente dejó corriendo en segundo plano (Bash con `run_in_background`). */
export const BackgroundTask = z.object({
  sessionId: z.string(),
  taskId: z.string(),
  description: z.string(),
  status: TaskStatus,
  startedAt: z.number(),
  endedAt: z.number().nullable(),
});
export type BackgroundTask = z.infer<typeof BackgroundTask>;

/** El final de la salida de una tarea (los últimos ~8 KB), con sus secuencias de escape. */
export const TaskOutput = z.object({ output: z.string(), truncated: z.boolean() });
export type TaskOutput = z.infer<typeof TaskOutput>;

export const TaskMessages = {
  "tasks.list": z.object({}),
  "task.output": z.object({ sessionId: z.string(), taskId: z.string() }),
  "task.stop": z.object({ sessionId: z.string(), taskId: z.string() }),
} as const;
