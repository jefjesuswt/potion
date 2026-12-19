// Comandos que los agentes dejaron corriendo en segundo plano (BackgroundCommands.kt).
import type { Tone } from "../kit/Chip.tsx";

export interface BackgroundCommand {
  sessionId: string;
  commandId: string;
  description: string;
  status: "running" | "completed" | "failed" | "stopped";
  startedAt: number;
  endedAt: number | null;
}

/** Cuántas terminadas se ven, además de todas las que siguen corriendo. */
const ENDED_SHOWN = 3;

export const isRunning = (c: BackgroundCommand): boolean => c.status === "running";

/** Todos los que corren y los últimos terminados, el más reciente primero. */
export function shownCommands(commands: BackgroundCommand[]): BackgroundCommand[] {
  const sorted = [...commands].sort((a, b) => b.startedAt - a.startedAt);
  return [...sorted.filter(isRunning), ...sorted.filter((c) => !isRunning(c)).slice(0, ENDED_SHOWN)];
}

/** El comando abierto, al día. Si el hub ya no lo conoce (se reinició), murió con él. */
export function liveCommand(commands: BackgroundCommand[], last: BackgroundCommand): BackgroundCommand {
  return commands.find((c) => c.commandId === last.commandId && c.sessionId === last.sessionId) ?? (isRunning(last) ? { ...last, status: "stopped" } : last);
}

export const COMMAND_STATUS: Record<BackgroundCommand["status"], { label: string; tone: Tone }> = {
  running: { label: "Running", tone: "info" },
  completed: { label: "Done", tone: "ok" },
  failed: { label: "Failed", tone: "err" },
  stopped: { label: "Stopped", tone: "neutral" },
};
