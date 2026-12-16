// Comandos que los agentes dejaron corriendo en segundo plano (BackgroundTasks.kt).
import type { Tone } from "../kit/Chip.tsx";

export interface BackgroundTask {
  sessionId: string;
  taskId: string;
  description: string;
  status: "running" | "completed" | "failed" | "stopped";
  startedAt: number;
  endedAt: number | null;
}

/** Cuántas terminadas se ven, además de todas las que siguen corriendo. */
const ENDED_SHOWN = 3;

export const isRunning = (t: BackgroundTask): boolean => t.status === "running";

/** Todas las que corren y las últimas terminadas, la más reciente primero. */
export function shownTasks(tasks: BackgroundTask[]): BackgroundTask[] {
  const sorted = [...tasks].sort((a, b) => b.startedAt - a.startedAt);
  return [...sorted.filter(isRunning), ...sorted.filter((t) => !isRunning(t)).slice(0, ENDED_SHOWN)];
}

/** La tarea abierta, al día. Si el hub ya no la conoce (se reinició), murió con él. */
export function liveTask(tasks: BackgroundTask[], last: BackgroundTask): BackgroundTask {
  return tasks.find((t) => t.taskId === last.taskId && t.sessionId === last.sessionId) ?? (isRunning(last) ? { ...last, status: "stopped" } : last);
}

export const TASK_STATUS: Record<BackgroundTask["status"], { label: string; tone: Tone }> = {
  running: { label: "Running", tone: "info" },
  completed: { label: "Done", tone: "ok" },
  failed: { label: "Failed", tone: "err" },
  stopped: { label: "Stopped", tone: "neutral" },
};
